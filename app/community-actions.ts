"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { viewer, hashToken, issueSession, setSessionCookie, SESSION_COOKIE } from "@/lib/community/auth";
import { updateAccount } from "@/lib/community/account";
import { projectPath, usernameConflict } from "@/lib/community/handles";
import { pool, transaction } from "@/lib/community/db";
import { DomainError, type User } from "@/lib/community/types";
import * as service from "@/lib/community/service";
import {
  prepareImages,
  writeImages,
  discardImages,
} from "@/lib/community/uploads";
import { communityCopy } from "@/lib/community/locale";
export type ActionState = { error?: string; success?: boolean };
export async function communityAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const copy = await communityCopy(),
    user = await viewer();
  if (!user) return { error: copy.forbidden };
  const action = String(form.get("action"));
  if (action === "logout") {
    const jar = await cookies(),
      token = jar.get(SESSION_COOKIE)?.value;
    if (token)
      await pool().query("DELETE FROM auth_sessions WHERE token_hash=$1", [
        hashToken(token),
      ]);
    jar.delete(SESSION_COOKIE);
    redirect("/");
  }
  if (action === "rename" || action === "password" || action === "disconnect") {
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    if (!token) return { error: copy.forbidden };
    try {
      const result = await transaction(async (db) => {
        const error = await updateAccount(db, user.id, hashToken(token), form);
        if (error) return { error } as const;
        return { token: action === "rename" ? null : await issueSession(db, user.id) };
      });
      if (result.error) {
        if (result.error === "verifyRequired") revalidatePath("/dashboard");
        return { error: copy[result.error] };
      }
      if (result.token) await setSessionCookie(result.token);
    } catch (error) {
      if (usernameConflict(error)) return { error: copy.usernameTaken };
      console.error("Could not update account", action);
      return { error: copy.unexpected };
    }
    revalidatePath("/", "layout");
    redirect(`/dashboard?updated=${action}#account`);
  }
  const data = Object.fromEntries(form.entries()) as Record<string, unknown>;
  // A control named "id" shadows HTMLFormElement.id. React uses that DOM
  // property when collecting named submit buttons, which can drop their values.
  data.id = form.get("record_id");
  let destination: string | undefined;
  let removedImages: string[] = [];
  let images: Awaited<ReturnType<typeof prepareImages>> = [];
  try {
    if (action === "profile") {
      const file = form.get("avatar");
      if (file instanceof File && file.size > 0) {
        images = await prepareImages([file], "", "avatar");
      }
    }
    if (action === "project") {
      const file = form.get("banner");
      if (file instanceof File && file.size > 0) {
        images = await prepareImages([file], String(form.get("banner_alt") || ""));
      }
    }
    if (action === "submission") {
      images = await prepareImages(
        form
          .getAll("photos")
          .filter((v): v is File => v instanceof File && v.size > 0),
        String(form.get("photo_description") || form.get("title") || ""),
      );
      data.credits = form.getAll("credits");
      data.remove_images = form.getAll("remove_images");
    }
    await transaction(async (db) => {
      const current = (
        await db.query<User>(
          `SELECT * FROM users WHERE id=$1 AND NOT suspended FOR ${action === "profile" ? "UPDATE" : "SHARE"}`,
          [user.id],
        )
      ).rows[0];
      if (!current) throw new DomainError("forbidden");
      switch (action) {
        case "member":
          await service.changeMember(db, current, data);
          break;
        case "project":
        case "submission": {
          const result = action === "project"
            ? await service.saveProject(db, current, data, images[0]?.id)
            : await service.saveSubmission(db, current, data, images);
          removedImages = result.removedImages;
          destination = projectPath(result.projectSlug);
          break;
        }
        case "session": {
          data.submissions_open = form.get("submissions_open") === "yes";
          data.attendance =
            form.get("attendance") === ""
              ? null
              : Number(form.get("attendance"));
          data.registrations =
            form.get("registrations") === ""
              ? null
              : Number(form.get("registrations"));
          await service.saveSession(db, current, data);
          break;
        }
        case "moderate":
          await service.moderate(db, current, data);
          break;
        case "feature":
          await service.feature(db, current, data);
          break;
        case "user":
          await service.manageUser(db, current, data);
          break;
        case "delete_user":
          removedImages = await service.deleteUser(db, current, data);
          break;
        case "profile":
          removedImages = await service.saveProfile(db, current, data, images[0]?.id);
          break;
        default:
          throw new DomainError("invalid");
      }
      if (images.length) await writeImages(images);
    });
  } catch (error) {
    await discardImages(images.map((i) => i.id));
    if (error instanceof DomainError)
      return {
        error: error.code === "closed" ? copy.closedError : copy[error.code],
      };
    if ((error as { constraint?: string }).constraint === "project_slugs_pkey")
      return { error: copy.projectSlugTaken };
    if ((error as { code?: string }).code === "23505")
      return { error: copy.duplicate };
    console.error("Community action failed", action);
    return { error: copy.unexpected };
  }
  await discardImages(removedImages);
  revalidatePath("/", "layout");
  if (destination) redirect(destination);
  return { success: true };
}
