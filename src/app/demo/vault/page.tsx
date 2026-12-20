import type { Metadata } from "next";
import DemoVaultClient from "@/components/DemoVaultClient";

export const metadata: Metadata = {
  title: "Sample Vault · hiplah",
  description:
    "Explore hiplah Vault At-the-Counter cards with 1-tap PNR copy, Show to Driver taxi card, and Ticket viewer with no sign-in required.",
};

export default function DemoVaultPage() {
  return <DemoVaultClient />;
}
