import { chatGPTSignInPath, getChatGPTUser } from "./chatgpt-auth";
import Kalo from "./kalo/app";
import { firstLoad } from "./kalo/first-load";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getChatGPTUser();
  if (!user) return (
    <main className="sign-in">
      {/* eslint-disable-next-line @next/next/no-img-element -- kleines Logo, keine Optimierung nötig */}
      <img className="sign-in-mark" src="/kalo-gesicht-2-128.png" width="64" height="64" alt="" />
      <h1>Kalo</h1>
      <p>Deine Karteikarten und dein Lernstand sind mit deinem ChatGPT Konto verbunden.</p>
      <a className="primary button" href={chatGPTSignInPath("/")} target="_top">Mit ChatGPT anmelden</a>
    </main>
  );
  return <><script dangerouslySetInnerHTML={{ __html: firstLoad(user.userId) }} /><Kalo accountId={user.userId} /></>;
}
