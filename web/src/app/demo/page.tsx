import type { Metadata } from "next";
import { Workspace } from "@/components/Workspace";
import { demoSchool } from "@/lib/demo";

export const metadata: Metadata = { title: "Demoschool · Roostr" };

export default function DemoPage() {
  return <Workspace school={demoSchool} />;
}
