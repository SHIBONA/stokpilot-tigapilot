"use client";
import { useRouter, usePathname } from "next/navigation";
import { App } from "../App";
export default function Page() {
  const router = useRouter(),
    path = usePathname();
  return (
    <App
      key={path}
      path={path}
      go={(url) => router.push(url)}
      replace={(url) => router.replace(url)}
    />
  );
}
