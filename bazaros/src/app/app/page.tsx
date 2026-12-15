import { redirect } from "next/navigation";
import { homeSection } from "@/features/workspace/sections";
import { requireWorkspace } from "@/lib/session";

export default async function WorkspaceHome() {
  const { workspace } = await requireWorkspace();
  redirect(`/app/${homeSection(workspace.businessType, workspace.role)}`);
}
