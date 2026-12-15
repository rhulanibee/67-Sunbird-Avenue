import { redirect } from "next/navigation";
import { getSessionUser, homeFor } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const user = await getSessionUser();
  if (user) redirect(homeFor(user.role));

  const sp = await searchParams;
  const nextPath = typeof sp.next === "string" && /^\/(owner|tenant)\//.test(sp.next) ? sp.next : undefined;

  return <LoginForm nextPath={nextPath} />;
}
