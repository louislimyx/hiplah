import { redirect } from "next/navigation";

export default function PlansHubRedirectPage() {
  redirect("/dashboard?module=plan");
}
