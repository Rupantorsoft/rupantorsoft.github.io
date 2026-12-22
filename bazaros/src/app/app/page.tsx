import { redirect } from "next/navigation";
import { homeSection } from "@/features/workspace/sections";
import { requireWorkspace } from "@/lib/session";

export default async function WorkspaceHome() {
  const { workspace, planNotice } = await requireWorkspace();
  if (planNotice?.locked) redirect("/app/locked");
  redirect(`/app/${homeSection(workspace.businessType, workspace.role)}`);
}
