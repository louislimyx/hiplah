"use client";

import { useState } from "react";
import ShareQrModal from "@/components/ShareQrModal";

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
      <button className="profile-copy-link" type="button" onClick={() => void copyLink()}>
        {copied ? "Copied" : "Copy Profile Link"}
      </button>
      <ShareQrModal
        isOpen={Boolean(profileUrl)}
        onClose={() => setProfileUrl("")}
        url={profileUrl}
        title={`@${username}`}
        linkCopied={linkCopied}
      />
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
