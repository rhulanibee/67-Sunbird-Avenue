import { redirect } from "next/navigation";
import { getSessionUser, homeFor } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function RootPage() {
  const user = await getSessionUser();
  if (user) redirect(homeFor(user.role));
  redirect("/login");
}
