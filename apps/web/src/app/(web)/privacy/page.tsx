import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteNav } from "@/components/web/site";
import { ContactEmail, LegalDraftNotice, LegalPage } from "@/components/web/legal";

export const metadata: Metadata = { title: "Privacy notice" };

/**
 * DRAFT. The founder must review this text and confirm every processor and retention period before StudyPilot
 * opens to anyone outside invited testers.
 */
export default function PrivacyPage() {
  return (
    <div className="min-h-dvh bg-canvas">
      <SiteNav />
      <LegalPage title="Privacy notice" updated="30 December 2026">
        <LegalDraftNotice />

        <p>
          StudyPilot is a study planner for college and university students, run by its founder, Rishikesh Sarangi,
          in India. This notice says what we collect, why, who helps us run the service, and how you can see,
          correct or delete your information. StudyPilot is for people aged 18 or over.
        </p>

        <h2>What we collect</h2>
        <ul>
          <li>
            <strong>Early-access form:</strong> your name, email, what you&apos;re preparing for, your college and
            graduation year if you give them, an optional exam or drive month, whether you&apos;re open to a feedback call, your
            consent and when you gave it, and which link brought you (for example a LinkedIn post or a friend&apos;s
            referral code).
          </li>
          <li><strong>Your account:</strong> your email address, the name you give, and your settings (theme, language, daily minutes, reminders).</li>
          <li>
            <strong>Your studying:</strong> goals, roadmaps, lessons, quiz answers and scores, review cards, study
            time and streaks, and any notes, PDFs or links you add to your Vault.
          </li>
          <li>
            <strong>Your AI questions:</strong> what you ask the AI, its answers and the passages it quoted from your
            notes, so you can reopen and search them and your
            tutor remembers what you&apos;ve already asked.
          </li>
          <li><strong>Technical records:</strong> error reports and request logs that help us fix problems.</li>
        </ul>

        <h2>Why we use it</h2>
        <ul>
          <li>To run early access: invite you, keep you updated, and ask for feedback if you said that&apos;s fine.</li>
          <li>To make your study plan, lessons and quizzes, and to keep your progress.</li>
          <li>To send the emails you chose, such as study reminders. You can turn them off at any time.</li>
          <li>To keep the service working and safe, and to understand which parts students use, in aggregate.</li>
        </ul>
        <p>We don&apos;t sell your information, and we don&apos;t use it for advertising.</p>

        <h2>Who helps us run StudyPilot</h2>
        <ul>
          <li><strong>Supabase</strong> stores the database, sign-in and uploaded files.</li>
          <li><strong>Neon</strong> stores your AI questions and answers, in a separate database outside India.</li>
          <li><strong>Google (Gemini API)</strong> generates roadmaps, lessons, quizzes and answers from what you type or upload.</li>
          <li><strong>Vercel</strong> hosts the website and app.</li>
          <li><strong>An email delivery service</strong> (such as Resend or an SMTP provider) will send automated emails once they&apos;re switched on. We&apos;ll name it here when we do.</li>
          <li><strong>YouTube</strong> is searched for videos that match a topic. Your personal details aren&apos;t sent with these searches.</li>
          <li>
            <strong>Tavily</strong> runs web searches for the AI, only when you turn on &ldquo;Search the web too&rdquo;
            or ask the tutor to search the web. It receives the search words the AI writes from your question, not your name or your notes.
          </li>
          <li><strong>Sentry</strong> receives error reports, when error tracking is switched on.</li>
        </ul>
        <p>Some of these providers process data outside India.</p>

        <h2>How long we keep it</h2>
        <p>
          Early-access details stay until StudyPilot launches publicly or you delete them, whichever comes first.
          Account and study data stay until you delete your account. Deleting it removes your profile, study data and
          AI questions from the live databases. You can also delete one question, or all of them, from Past questions
          in your Vault.
        </p>

        <h2>Your choices and rights</h2>
        <ul>
          <li>You can have your early-access details deleted at any time: reply to any early-access email, or write to <ContactEmail />.</li>
          <li>You can delete your account from Profile in the app.</li>
          <li>You can ask to see or correct what we hold, or withdraw consent, by writing to <ContactEmail />.</li>
        </ul>

        <h2>Contact</h2>
        <p>Questions or requests: <ContactEmail />. We aim to reply within 7 days.</p>
        <p>See also the <Link href="/terms">terms of use</Link>.</p>
      </LegalPage>
      <SiteFooter />
    </div>
  );
}
