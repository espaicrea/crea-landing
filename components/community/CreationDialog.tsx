"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Globe,
  Lock,
  Plus,
  X,
} from "lucide-react";
import { communityAction } from "@/app/community-actions";
import { useLanguage } from "@/components/LanguageProvider";
import { dictionary } from "@/lib/community/i18n";
import { validProjectSlug } from "@/lib/community/handles";
import { webLink } from "@/lib/community/markdown";
import FormattedText from "./FormattedText";

export default function CreationDialog({
  action,
  openOnMount = false,
  basics,
  details,
}: {
  action: "project" | "submission";
  openOnMount?: boolean;
  basics: ReactNode;
  details: ReactNode;
}) {
  const c = dictionary(useLanguage().locale);
  const isUpdate = action === "submission";
  const label = isUpdate ? c.newUpdate : c.newProject;
  const hash = isUpdate ? "#new-update" : "#new-project";
  const defaultVisibility = isUpdate ? "private" : "public";
  const hints = isUpdate
    ? { private: c.privateHint, public: c.publicUpdateHint }
    : { private: c.privateProjectHint, public: c.publicProjectHint };
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [summary, setSummary] = useState({
    title: "",
    description: "",
    session: "",
  });
  const [state, submit, pending] = useActionState(communityAction, {});
  const [submitted, setSubmitted] = useState(false);
  const steps = [
    c.projectBasics,
    isUpdate ? c.updateDetails : c.projectDetails,
    c.visibility,
  ];
  const last = step === steps.length - 1;

  function open() {
    dialog.current?.showModal();
    body.current
      ?.querySelector<HTMLElement>(
        "[data-step]:not([hidden]) :is(input:not([type=hidden]),select,textarea)",
      )
      ?.focus();
  }

  // Support direct links from the dashboard and session pages.
  useEffect(() => {
    function openFromHash() {
      if (location.hash === hash && !dialog.current?.open) open();
    }
    if (openOnMount) open();
    else openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, [hash, openOnMount]);

  useEffect(() => {
    if (!dialog.current?.open || !body.current) return;
    body.current.scrollTop = 0;
    body.current.focus({ preventScroll: true });
  }, [step]);

  function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    // Keep every field mounted (including the file input), but validate only
    // the current step. Going back must work even when a later field is invalid.
    const fields = body.current!.querySelectorAll<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >("[data-step]:not([hidden]) :is(input,textarea,select)");
    const data = new FormData(event.currentTarget);
    for (const field of fields) {
      if (["title", "description", "body"].includes(field.name)) {
        field.setCustomValidity(
          field.value.trim()
            ? ""
            : isUpdate
              ? c.updateBasicsRequired
              : c.projectBasicsRequired,
        );
      } else if (field.name === "credits") {
        field.setCustomValidity(data.has("credits") ? "" : c.creditsRequired);
      } else if (field instanceof HTMLInputElement && field.name === "photos") {
        const photos = Array.from(field.files ?? []);
        field.setCustomValidity(
          photos.length > 6
            ? c.tooManyImages
            : photos.some((photo) => photo.size > 5 * 1024 * 1024)
              ? c.imageError
              : "",
        );
      } else if (field.name === "slug") {
        const slug = field.value.trim().toLowerCase();
        field.setCustomValidity(slug && !validProjectSlug(slug) ? c.invalidProjectSlug : "");
      } else if (field.name === "repo_url") {
        field.setCustomValidity(
          field.value && !webLink(field.value) ? c.projectLinkInvalid : "",
        );
      }
      if (!field.reportValidity()) return;
    }
    if (!last) {
      if (step === 0) {
        const session = event.currentTarget.querySelector<HTMLSelectElement>(
          'select[name="session_id"]',
        );
        setSummary({
          title: String(data.get("title")).trim(),
          description: String(data.get(isUpdate ? "body" : "description")).trim(),
          session: session?.selectedOptions[0]?.text ?? "",
        });
      }
      setStep(step + 1);
      return;
    }
    setSubmitted(true);
    startTransition(() => submit(data));
  }

  return (
    <>
      <button
        type="button"
        className="community-button"
        id={hash.slice(1)}
        aria-haspopup="dialog"
        onClick={open}
      >
        <Plus size={19} aria-hidden="true" />
        {label}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="project-dialog"
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
        onClose={() => {
          if (location.hash === hash)
            history.replaceState(
              history.state,
              "",
              location.pathname + location.search,
            );
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget && !pending)
            event.currentTarget.close();
        }}
      >
        <header className="project-dialog-header">
          <h2 id={titleId}>{label}</h2>
          <button
            type="button"
            disabled={pending}
            aria-label={c.closeDialog}
            onClick={() => dialog.current?.close()}
          >
            <X aria-hidden="true" />
          </button>
        </header>
        <ol className="project-steps">
          {steps.map((label, index) => (
            <li key={index} aria-current={index === step ? "step" : undefined}>
              <span aria-hidden="true">
                {index < step ? <Check size={17} /> : index + 1}
              </span>
              {label}
            </li>
          ))}
        </ol>
        <form
          className="community-form"
          action={submit}
          onSubmit={advance}
          noValidate
          aria-busy={pending}
        >
          <input type="hidden" name="action" value={action} />
          <div
            className="project-step-body"
            ref={body}
            role="group"
            aria-label={steps[step]}
            tabIndex={-1}
          >
            <div data-step hidden={step !== 0}>
              {basics}
            </div>
            <div data-step hidden={step !== 1}>
              {details}
            </div>
            <div data-step hidden={!last}>
              {last && (
                <div className="project-summary">
                  {summary.session && (
                    <p className="community-hint">{summary.session}</p>
                  )}
                  <h3>{summary.title}</h3>
                  <FormattedText
                    className="line-clamp-3"
                    text={summary.description}
                  />
                </div>
              )}
              <fieldset className="project-visibility" disabled={pending}>
                <legend>{c.visibility}</legend>
                {(["private", "public"] as const).map((value) => {
                  const isPrivate = value === "private";
                  const Icon = isPrivate ? Lock : Globe;
                  return (
                    <label key={value}>
                      <input
                        type="radio"
                        name="visibility"
                        value={value}
                        defaultChecked={value === defaultVisibility}
                      />
                      <span>
                        <strong>
                          <Icon size={17} aria-hidden="true" />
                          {c[value]}
                        </strong>
                        {hints[value]}
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            </div>
          </div>
          {submitted && state.error && !pending && (
            <p role="alert" className="community-alert">
              {state.error}
            </p>
          )}
          <div className="project-dialog-actions">
            {step > 0 && (
              <button
                type="button"
                className="community-button secondary"
                disabled={pending}
                onClick={() => {
                  setSubmitted(false);
                  setStep(step - 1);
                }}
              >
                <ArrowLeft size={17} aria-hidden="true" /> {c.previousStep}
              </button>
            )}
            <button
              type="submit"
              className="community-button"
              disabled={pending}
            >
              {pending ? c.saving : last ? label : c.nextStep}
              {!last && <ArrowRight size={17} aria-hidden="true" />}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
