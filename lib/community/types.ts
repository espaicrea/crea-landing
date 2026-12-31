import type { SocialLinks } from "./social";

export type Visibility = "public" | "private";
export type Status = "pending" | "approved" | "rejected";
export type User = {
  id: string;
  github_id: string | null;
  github_login: string | null;
  username: string;
  name: string;
  bio: string;
  profile_visibility: Visibility;
  avatar_id: string | null;
  social_links: SocialLinks;
  role: "maker" | "admin";
  featured: boolean;
  suspended: boolean;
  deleted_at: Date | null;
};
export type Project = {
  slug: string;
  id: string;
  owner_id: string;
  title: string;
  description: string;
  writeup: string;
  banner_id: string | null;
  banner_alt: string;
  repo_url: string;
  visibility: Visibility;
  status: Status;
  review_note: string;
  featured: boolean;
  version: number;
};
export type Session = {
  id: string;
  number: number;
  title: string;
  date: string;
  description: string;
  luma_url: string;
  submissions_open: boolean;
  attendance: number | null;
  registrations: number | null;
  notes: string;
};
export type Submission = {
  id: string;
  project_id: string;
  session_id: string;
  author_id: string;
  title: string;
  body: string;
  visibility: Visibility;
  status: Status;
  review_note: string;
  version: number;
  project_slug?: string;
  project_title?: string;
  session_title?: string;
};
export type Media = { id: string; submission_id: string; alt: string };
export class DomainError extends Error {
  constructor(
    public code:
      | "forbidden"
      | "closed"
      | "duplicate"
      | "invalid"
      | "conflict"
      | "memberMissing"
      | "invalidSocial"
      | "invalidProjectSlug"
      | "confirmDeleteUser"
      | "imageError"
      | "tooManyImages",
  ) {
    super(code);
  }
}
