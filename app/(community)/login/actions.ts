"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { issueSession, setSessionCookie, viewer } from "@/lib/community/auth";
import { configured, transaction } from "@/lib/community/db";
import { usernameConflict } from "@/lib/community/handles";
import type { Key } from "@/lib/community/i18n";
import { authenticateLocal } from "@/lib/community/local-auth";

type State = { error?: Key; username?: string };

export async function localAction(
  _previous: State,
  form: FormData,
): Promise<State> {
  if (!configured()) return { error: "unavailable" };
  if (await viewer()) redirect("/dashboard");
  try {
    const ip = (await headers()).get("x-real-ip");
    const result = await transaction(async (db) => {
      const login = await authenticateLocal(db, form, ip);
      if ("error" in login) return login;
      return { token: await issueSession(db, login.userId) };
    });
    if ("error" in result) {
      const username = form.get("username");
      return {
        error: result.error,
        username: typeof username === "string" ? username.slice(0, 39) : "",
      };
    }
    await setSessionCookie(result.token);
  } catch (error) {
    if (usernameConflict(error)) return { error: "usernameTaken" };
    console.error("Local account authentication failed");
    return { error: "unexpected" };
  }
  redirect("/dashboard");
}
