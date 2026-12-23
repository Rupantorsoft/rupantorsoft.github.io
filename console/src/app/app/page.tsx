import type { Metadata } from "next";
import type { AppSlug } from "@/lib/auth/claims";
import { APP_INFO } from "@/lib/console/apps";
import { getOverview } from "@/lib/console/data";
import { AppIcon } from "./app-icon";
import { OpenButton } from "./open-button";

export const metadata: Metadata = { title: "কনসোল" };

function AppCard({ app, added }: { app: AppSlug; added: boolean }) {
  const { name, about } = APP_INFO[app];
  return (
    <li className="panel flex flex-col p-6">
      <span className="icon-tile size-12">
        <AppIcon app={app} className="size-6" />
      </span>
      <h3 className="mt-5 font-display text-xl font-bold">{name}</h3>
      <p className="mb-6 mt-1 leading-7 text-slate-400">{about}</p>
      <div className="mt-auto">
        <OpenButton app={app} label={added ? `${name} ওপেন করুন` : `${name} শুরু করুন`} className={`btn ${added ? "btn-primary" : "btn-ghost"}`}>
          {added ? "ওপেন করুন" : "শুরু করুন"}
        </OpenButton>
      </div>
    </li>
  );
}

export default async function ConsoleHome() {
  const { mine, more } = await getOverview();
  return (
    <>
      <h1 className="text-3xl font-bold sm:text-4xl">কোন সফটওয়্যার ব্যবহার করবেন?</h1>
      {mine.length > 0 && (
        <section aria-labelledby="mine">
          <h2 id="mine" className="mt-8 text-lg font-semibold">আপনার সফটওয়্যার</h2>
          <ul className="mt-4 grid gap-5 md:grid-cols-3">{mine.map((app) => <AppCard key={app} app={app} added />)}</ul>
        </section>
      )}
      {more.length > 0 && (
        <section aria-labelledby="more">
          <h2 id="more" className="mt-10 text-lg font-semibold">{mine.length > 0 ? "আরও যোগ করুন" : "শুরু করতে একটি বেছে নিন"}</h2>
          <ul className="mt-4 grid gap-5 md:grid-cols-3">{more.map((app) => <AppCard key={app} app={app} added={false} />)}</ul>
        </section>
      )}
    </>
  );
}
