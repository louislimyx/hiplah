import type { Metadata } from "next";
import DemoFinanceClient from "@/components/DemoFinanceClient";

export const metadata: Metadata = {
  title: "Sample Finance · hiplah",
  description:
    "Explore a multi-currency Expense Tracker with live currency conversion, group splits, and simplified settlements on hiplah.",
};

export default function DemoFinancePage() {
  return <DemoFinanceClient />;
}
