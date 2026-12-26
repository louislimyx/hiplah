import { redirect } from "next/navigation";

export default function VaultHubRedirectPage() {
  redirect("/dashboard?module=vault");
}
