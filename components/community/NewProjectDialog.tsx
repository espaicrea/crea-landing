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
import { webLink } from "@/lib/community/markdown";
import FormattedText from "./FormattedText";

export default function NewProjectDialog({
  basics,
  details,
}: {
  basics: ReactNode;
  details: ReactNode;
}) {
  const c = dictionary(useLanguage().locale);
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [summary, setSummary] = useState({ title: "", description: "" });
  const [state, submit, pending] = useActionState(communityAction, {});
  const [submitted, setSubmitted] = useState(false);
  const steps = [c.projectBasics, c.projectDetails, c.visibility];
  const last = step === steps.length - 1;

  function open() {
    dialog.current?.showModal();
    body.current
      ?.querySelector<HTMLElement>("[data-step]:not([hidden]) input")
      ?.focus();
  }

  // Keep old links to /dashboard#new-project working.
  useEffect(() => {
    function openFromHash() {
      if (location.hash === "#new-project" && !dialog.current?.open) open();
    }
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, []);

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
    for (const field of fields) {
      if (field.name === "title" || field.name === "description") {
        field.setCustomValidity(
          field.value.trim() ? "" : c.projectBasicsRequired,
        );
      } else if (field.name === "repo_url") {
        field.setCustomValidity(
          field.value && !webLink(field.value) ? c.projectLinkInvalid : "",
        );
      }
      if (!field.reportValidity()) return;
    }
    if (!last) {
      if (step === 0) {
        const data = new FormData(event.currentTarget);
        setSummary({
          title: String(data.get("title")).trim(),
          description: String(data.get("description")).trim(),
        });
      }
      setStep(step + 1);
      return;
    }
    const data = new FormData(event.currentTarget);
    setSubmitted(true);
    startTransition(() => submit(data));
  }

  return (
    <>
      <button
        type="button"
        className="community-button"
        aria-haspopup="dialog"
        onClick={open}
      >
        <Plus size={19} aria-hidden="true" />
        {c.newProject}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="project-dialog"
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
        onClose={() => {
          if (location.hash === "#new-project")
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
          <h2 id={titleId}>{c.newProject}</h2>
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
          <input type="hidden" name="action" value="project" />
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
                        defaultChecked={!isPrivate}
                      />
                      <span>
                        <strong>
                          <Icon size={17} aria-hidden="true" />
                          {c[value]}
                        </strong>
                        {isPrivate ? c.privateProjectHint : c.publicProjectHint}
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
              {pending ? c.saving : last ? c.newProject : c.nextStep}
              {!last && <ArrowRight size={17} aria-hidden="true" />}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
