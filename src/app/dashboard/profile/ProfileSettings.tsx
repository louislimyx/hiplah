"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { convertHeicToJpeg, isHeicFile } from "@/lib/heic-client";
import { validateUsername } from "@/lib/username";
import ShareQrModal from "@/components/ShareQrModal";
import SignOutButton from "@/components/SignOutButton";
import WorkspaceMenu from "@/components/WorkspaceMenu";
import ProfileMenu from "@/components/ProfileMenu";

export type ProfileSettingsData = {
  username: string | null;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
};

export default function ProfileSettings({
  initialProfile,
  onboarding,
}: {
  initialProfile: ProfileSettingsData;
  onboarding: boolean;
}) {
  const router = useRouter();
  const [username, setUsername] = useState(initialProfile.username ?? "");
  const [displayName, setDisplayName] = useState(initialProfile.displayName);
  const [bio, setBio] = useState(initialProfile.bio);
  const [avatarUrl, setAvatarUrl] = useState(initialProfile.avatarUrl);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [error, setError] = useState("");
  const [profileQrUrl, setProfileQrUrl] = useState("");
  const [profileLinkCopied, setProfileLinkCopied] = useState(false);
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [displayNameTouched, setDisplayNameTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [usernameServerError, setUsernameServerError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const usernameValidationError = username.trim()
    ? validateUsername(username)
    : "Enter a username.";
  const displayNameValidationError = displayName.trim()
    ? null
    : "Enter a display name.";
  const usernameError =
    usernameServerError ||
    (usernameTouched || submitted ? usernameValidationError : null);
  const displayNameError =
    displayNameTouched || submitted ? displayNameValidationError : null;

  async function saveProfile() {
    if (saving) return;
    setSubmitted(true);
    setUsernameTouched(true);
    setDisplayNameTouched(true);
    setUsernameServerError("");
    if (usernameValidationError || displayNameValidationError) return;
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, displayName, bio }),
      });
      const payload = (await response.json()) as {
        error?: string;
        field?: "username" | "displayName";
        profile?: ProfileSettingsData;
      };
      if (!response.ok || !payload.profile) {
        if (payload.field === "username") {
          setUsernameServerError(
            payload.error ?? "Unable to save username. Please pick another one.",
          );
          return;
        }
        throw new Error(payload.error ?? "Unable to save profile.");
      }
      setUsername(payload.profile.username ?? "");
      setDisplayName(payload.profile.displayName);
      setBio(payload.profile.bio);
      setAvatarUrl(payload.profile.avatarUrl);
      setSaved(true);
      if (onboarding) {
        router.replace("/dashboard");
      }
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "Unable to save profile.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function uploadAvatar(file: File | undefined) {
    if (!file || avatarBusy) return;
    setAvatarBusy(true);
    setError("");
    try {
      if (file.size > 5 * 1024 * 1024) {
        throw new Error("Avatar images must be 5 MB or smaller.");
      }
      const preparedFile = isHeicFile(file) ? await convertHeicToJpeg(file) : file;
      if (preparedFile.size > 5 * 1024 * 1024) {
        throw new Error("Avatar images must be 5 MB or smaller.");
      }
      const formData = new FormData();
      formData.set("avatar", preparedFile);
      const response = await fetch("/api/profile/avatar", {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json()) as {
        error?: string;
        avatarUrl?: string;
      };
      if (!response.ok || !payload.avatarUrl) {
        throw new Error(payload.error ?? "Unable to upload avatar.");
      }
      setAvatarUrl(payload.avatarUrl);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Unable to upload avatar.",
      );
    } finally {
      setAvatarBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function removeAvatar() {
    if (avatarBusy) return;
    setAvatarBusy(true);
    setError("");
    try {
      const response = await fetch("/api/profile/avatar", { method: "DELETE" });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to remove avatar.");
      }
      setAvatarUrl(null);
    } catch (removeError) {
      setError(
        removeError instanceof Error
          ? removeError.message
          : "Unable to remove avatar.",
      );
    } finally {
      setAvatarBusy(false);
    }
  }

  async function copyProfileLink() {
    if (!username) return;
    const url = `${window.location.origin}/u/${username}`;
    setProfileLinkCopied(false);
    setProfileQrUrl(url);
    const copied = await copyText(url);
    setProfileLinkCopied(copied);
    if (copied) setSaved(true);
  }

  return (
    <main className="profile-settings-shell">
      <header className="profile-settings-header">
        <Link className="auth-brand" href="/dashboard" aria-label="Back to dashboard">
          <svg className="brand-mark" viewBox="0 0 38 26" aria-hidden="true">
            <path d="M17.25 3.5 2.75 6.4v15.8l14.5-2.45V3.5Z" />
            <path d="m20.75 3.5 14.5 2.9v15.8l-14.5-2.45V3.5Z" />
          </svg>
          <span>hiplah</span>
        </Link>
        <div className="profile-header-actions">
          {!onboarding && (
            <Link className="profile-back-link" href="/dashboard">
              Back to Dashboard
            </Link>
          )}
          <SignOutButton className="profile-sign-out" />
          <ProfileMenu
            displayName={displayName}
            username={username}
            avatarUrl={avatarUrl}
          />
          <WorkspaceMenu />
        </div>
      </header>

      <section className="profile-settings-title">
        <h1>Profile Settings</h1>
        <p>Choose how you appear when you share chapters on your profile.</p>
      </section>

      <form
        className="profile-settings-card"
        aria-label="Profile settings"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void saveProfile();
        }}
      >
        <div className="profile-avatar-section">
          <div className="profile-avatar-preview">
            {avatarUrl ? (
              <Image src={avatarUrl} alt="" width={64} height={64} unoptimized />
            ) : (
              <span aria-hidden="true">{displayName.trim().charAt(0).toUpperCase() || "h"}</span>
            )}
          </div>
          <div className="profile-avatar-actions">
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,.heic,.heif,image/heic,image/heif"
              onChange={(event) => {
                void uploadAvatar(event.currentTarget.files?.[0]);
              }}
            />
            <button
              type="button"
              disabled={avatarBusy}
              onClick={() => inputRef.current?.click()}
            >
              {avatarBusy ? "Working..." : avatarUrl ? "Change Photo" : "Upload Photo"}
            </button>
            {avatarUrl && (
              <button type="button" disabled={avatarBusy} onClick={() => void removeAvatar()}>
                Remove
              </button>
            )}
          </div>
        </div>

        <label className="profile-settings-field">
          <span>Username</span>
          <input
            className={usernameError ? "profile-field-invalid" : ""}
            value={username}
            onChange={(event) => {
              const nextUsername = event.target.value.toLowerCase();
              setUsername(nextUsername);
              setUsernameServerError("");
              if (username && !nextUsername.trim()) setUsernameTouched(true);
              setSaved(false);
            }}
            onBlur={() => {
              setUsername((current) => current.trim().toLowerCase());
              setUsernameTouched(true);
            }}
            placeholder="Unique username for your profile link"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-required="true"
            aria-invalid={Boolean(usernameError)}
          />
          <small className={usernameError ? "profile-validation-error" : undefined}>
            {usernameError ??
              "Unique handle used for your shared profile link (/u/yourname)."}
          </small>
        </label>

        <label className="profile-settings-field">
          <span>Display Name</span>
          <input
            value={displayName}
            maxLength={60}
            onChange={(event) => {
              const nextDisplayName = event.target.value;
              setDisplayName(nextDisplayName);
              if (displayName && !nextDisplayName.trim()) {
                setDisplayNameTouched(true);
              }
              setSaved(false);
            }}
            onBlur={() => {
              setDisplayName((current) => current.trim());
              setDisplayNameTouched(true);
            }}
            placeholder="How your name appears on your profile..."
            aria-required="true"
            aria-invalid={Boolean(displayNameError)}
          />
          <small className={displayNameError ? "profile-validation-error" : undefined}>
            {displayNameError ?? "Shown on your public profile and shared chapters."}
          </small>
        </label>

        <label className="profile-settings-field">
          <span>About</span>
          <textarea
            value={bio}
            maxLength={240}
            onChange={(event) => {
              setBio(event.target.value);
              setSaved(false);
            }}
            placeholder="A short note about your travels or photography..."
          />
          <small className="profile-character-count">{bio.length} / 240</small>
        </label>

        {error && <p className="profile-settings-error" role="alert">{error}</p>}

        <div className="profile-save-row">
          <button
            type="submit"
            disabled={saving}
          >
            {saving ? "Saving..." : "Save Profile"}
          </button>
          <span aria-live="polite">{saved ? "Saved" : ""}</span>
        </div>
      </form>

      {username && !usernameValidationError && !usernameServerError && (
        <section className="profile-link-card" aria-label="Your profile link">
          <div>
            <span>Your profile</span>
            <strong>/u/{username}</strong>
          </div>
          <div>
            <button type="button" onClick={() => void copyProfileLink()}>
              Copy Profile Link
            </button>
            <Link href={`/u/${username}`}>View Profile</Link>
          </div>
        </section>
      )}
      <ShareQrModal
        isOpen={Boolean(profileQrUrl)}
        onClose={() => setProfileQrUrl("")}
        url={profileQrUrl}
        title={displayName.trim() || `@${username}`}
        linkCopied={profileLinkCopied}
      />
    </main>
  );
}

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  }
}
