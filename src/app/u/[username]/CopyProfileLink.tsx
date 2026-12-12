"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { loadShareQrModal } from "@/lib/lazy-modals";

const ShareQrModal = dynamic(loadShareQrModal, { ssr: false });

export default function CopyProfileLink({
  username,
}: {
  username: string;
}) {
  const [copied, setCopied] = useState(false);
  const [profileUrl, setProfileUrl] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);

  async function copyLink() {
    const url = `${window.location.origin}/u/${username}`;
    setLinkCopied(false);
    setProfileUrl(url);
    const didCopy = await copyText(url);
    setLinkCopied(didCopy);
    if (didCopy) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  }

  return (
    <>
      <button
        className="profile-copy-link"
        type="button"
        onMouseEnter={() => void loadShareQrModal()}
        onFocus={() => void loadShareQrModal()}
        onClick={() => void copyLink()}
      >
        {copied ? "Copied" : "Copy Profile Link"}
      </button>
      {profileUrl && (
        <ShareQrModal
          isOpen
          onClose={() => setProfileUrl("")}
          url={profileUrl}
          title={`@${username}`}
          linkCopied={linkCopied}
        />
      )}
    </>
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
