import { redirect } from "next/navigation";
import { acceptInvites } from "@/features/team/accept";
import { homeSection } from "@/features/workspace/sections";
import { requireWorkspace } from "@/lib/session";

export default async function WorkspaceHome() {
  await acceptInvites(); // before the workspaces are read, so a new shop is in the list
  const { workspace, planNotice } = await requireWorkspace();
  if (planNotice?.locked) redirect("/app/locked");
  redirect(`/app/${homeSection(workspace.businessType, workspace.role)}`);
}
