import { redirect } from "next/navigation";

export default function FinanceHubRedirectPage() {
  redirect("/dashboard?module=finance");
}
