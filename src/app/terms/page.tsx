import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms & Conditions",
  description:
    "Terms and Conditions for hiplah Chapters, hiplah Plan, and related tools.",
};

export default function TermsPage() {
  return (
    <div className="terms-page">
      <header className="terms-header">
        <Link className="auth-brand" href="/" aria-label="hiplah home">
          <svg className="brand-mark" viewBox="0 0 38 26" aria-hidden="true">
            <path d="M17.25 3.5 2.75 6.4v15.8l14.5-2.45V3.5Z" />
            <path d="m20.75 3.5 14.5 2.9v15.8l-14.5-2.45V3.5Z" />
          </svg>
          <span>hiplah</span>
        </Link>
        <Link className="terms-back-link" href="/">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m12.75 4.5-5.5 5.5 5.5 5.5M7.75 10h8" />
          </svg>
          Back to hiplah
        </Link>
      </header>

      <main className="terms-main">
        <div className="terms-heading">
          <p className="chapter-kicker">Legal</p>
          <h1>Terms &amp; Conditions</h1>
          <p>Last Updated: December 2026</p>
        </div>

        <div className="terms-intro">
          These Terms and Conditions (“Terms”) govern access to and use of hiplah,
          including its website, hiplah Chapters, hiplah Plan, hosting features,
          sharing links, and related group planning or future tools
          (collectively, the “Service”). Please read them carefully.
        </div>

        <ol className="terms-list">
          <li>
            <h2>Acceptance of Terms</h2>
            <p>
              By accessing, browsing, registering for, or using hiplah, you agree
              to be bound by these Terms and all applicable laws. If you do not
              agree, you must stop using the Service. These Terms form a binding
              agreement between you and the creator and operators of hiplah
              (“hiplah”, “we”, “us”, or “our”). You represent that you are at
              least the age of legal majority in your jurisdiction, or that you
              have permission from a parent or legal guardian who accepts these
              Terms on your behalf.
            </p>
          </li>

          <li>
            <h2>Description of Service &amp; Beta Status</h2>
            <p>
              hiplah provides photo chapters and lightweight planning tools.
              hiplah Chapters lets users organize photographs and publish
              shareable chapters, subchapters, and guest interactions. hiplah
              Plan supports schedules, locations, notes, companion
              collaboration links, and optional public display of itineraries
              on linked chapters. Related or future tools may support group
              planning and shared expenses. The Service is currently offered in
              Beta. Beta features may be incomplete, unstable, changed,
              restricted, interrupted, or discontinued at any time and without
              notice. We may add, remove, or revise features, storage limits,
              processing behavior, access methods, or other parts of the
              Service while the Beta continues.
            </p>
          </li>

          <li>
            <h2>Accounts, Shared Links &amp; Companion PINs</h2>
            <p>
              Account access is provided through Google Sign-In via Supabase
              Auth or another method we make available. You are responsible for
              keeping your account and devices secure and for all activity
              performed through your account. A shareable chapter URL acts as a
              bearer link: anyone who has the URL may be able to view and
              interact with that chapter. Chapter owners can choose whether
              visitors see download buttons for Everyone or Only me, but anyone
              viewing a page may still capture or redistribute displayed
              content.
            </p>
            <p>
              You are responsible for deciding whom to give a chapter URL,
              companion plan URL, or companion PIN. If a companion link or PIN
              is disclosed, you should use Reset Link or change the PIN. We
              cannot control how a person with a shared URL, PIN, or downloaded
              copy uses that access.
            </p>
          </li>

          <li>
            <h2>User Content, Ownership &amp; License</h2>
            <p>
              You retain all ownership rights in photographs, captions, margin
              notes, itineraries, schedules, stop details, companion-submitted
              stops, names, and other material you upload or submit (“User
              Content”). To provide the Service, you grant hiplah a limited,
              non-exclusive, worldwide, royalty-free license to host, store,
              reproduce, transmit, process, resize, convert, compress, create
              display or thumbnail versions of, and display your User Content
              only as reasonably necessary to operate, maintain, secure, and
              improve the Service and to make your chapters available through
              your selected sharing settings. We may use trusted infrastructure
              and processing providers to perform these functions on our
              behalf.
            </p>
            <p>
              You warrant that you own or have all rights, permissions, and
              consents necessary to upload and share each item of User Content,
              including any rights of the people or property depicted. You
              remain responsible for obtaining releases and permissions, and
              for ensuring that your User Content does not violate any law,
              privacy right, publicity right, contract, or third-party
              intellectual property right.
            </p>
          </li>

          <li>
            <h2>Acceptable Use &amp; Prohibited Conduct</h2>
            <p>
              You may use the Service only for lawful, personal, and legitimate
              purposes. You must not upload, publish, or share content that is
              illegal; infringes copyright, trademarks, or other rights;
              contains child sexual abuse material or other sexual exploitation
              of minors; depicts or facilitates abuse, exploitation, threats,
              or unlawful harassment; contains malware, malicious code, or
              deceptive links; attempts to gain unauthorized access to systems
              or accounts; interferes with the availability or security of the
              Service; or violates the privacy or safety of another person.
            </p>
            <p>
              You must not use automated means to scrape, overload, probe, or
              bypass safeguards, or use hiplah to distribute spam or fraudulent
              material. We may investigate suspected violations and, in our
              sole discretion, remove content, restrict sharing, preserve
              records where legally appropriate, suspend or terminate access,
              and report conduct to relevant authorities. No decision to review
              or remove material creates a continuing duty to monitor.
            </p>
          </li>

          <li>
            <h2>No Backup Guarantee &amp; Data Loss</h2>
            <p>
              hiplah is a sharing and presentation service, not a permanent
              archival, preservation, or backup service. You are solely
              responsible for maintaining current, independent local or other
              backups of every original photograph and file that matters to
              you. Hosting, processing, compression, account deletion, system
              failure, storage transitions, or other events may result in the
              loss, damage, degradation, or unavailability of User Content.
              We do not guarantee that any file, chapter, caption, interaction,
              or version of a file can be recovered, restored, or retained.
            </p>
          </li>

          <li>
            <h2>Disclaimer of Warranties</h2>
            <p>
              TO THE MAXIMUM EXTENT PERMITTED BY LAW, THE SERVICE AND ALL
              CONTENT, FEATURES, LINKS, DOWNLOADS, AND RESULTS ARE PROVIDED
              “AS IS” AND “AS AVAILABLE”, WITH ALL FAULTS. HIPLAH EXPRESSLY
              DISCLAIMS ALL EXPRESS AND IMPLIED WARRANTIES, INCLUDING IMPLIED
              WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE,
              QUIET ENJOYMENT, TITLE, NON-INFRINGEMENT, ACCURACY, AVAILABILITY,
              SECURITY, AND ERROR-FREE OR UNINTERRUPTED OPERATION. WE DO NOT
              WARRANT THAT THE SERVICE WILL MEET YOUR REQUIREMENTS, THAT
              CONTENT WILL ALWAYS BE AVAILABLE, OR THAT ACCESS WILL BE FREE
              FROM UNAUTHORIZED USE, DATA LOSS, ATTACK, OR TECHNICAL FAILURE.
            </p>
          </li>

          <li>
            <h2>Limitation of Liability</h2>
            <p>
              TO THE MAXIMUM EXTENT PERMITTED BY LAW, HIPLAH AND ITS CREATOR,
              OPERATORS, PERSONNEL, AFFILIATES, AND SERVICE PROVIDERS SHALL NOT
              BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
              EXEMPLARY, CONSEQUENTIAL, OR PUNITIVE DAMAGES, OR FOR ANY LOSS
              OF PHOTOGRAPHS, FILES, DATA, PROFITS, REVENUE, BUSINESS,
              OPPORTUNITY, REPUTATION, OR GOODWILL, WHETHER ARISING IN
              CONTRACT, TORT, STRICT LIABILITY, OR OTHERWISE, EVEN IF ADVISED
              THAT SUCH DAMAGES WERE POSSIBLE. This includes loss or disclosure
              resulting from unauthorized access or compromise.
            </p>
            <p>
              Our aggregate liability arising out of or relating to the Service
              or these Terms shall be capped at zero dollars (S$0) while the
              Service is provided free during Beta. If a paid service is later
              introduced, the aggregate cap will be the amount you actually
              paid to hiplah during the twelve months preceding the event
              giving rise to the claim. This means the applicable cap is zero
              during free Beta or the fees paid during the relevant period,
              whichever is less. The
              limitations in this section apply to the fullest extent permitted
              by law and allocate risk even where an exclusive remedy fails of
              its essential purpose. Nothing in these Terms excludes liability
              that cannot lawfully be excluded.
            </p>
          </li>

          <li>
            <h2>Indemnification</h2>
            <p>
              You agree to defend, indemnify, and hold harmless hiplah and its
              creator, operators, personnel, affiliates, and service providers
              from and against any claim, demand, investigation, proceeding,
              liability, damage, loss, cost, judgment, and expense, including
              reasonable legal fees, arising from or relating to your User
              Content, your use or sharing of the Service, your breach of these
              Terms, or your violation of any law or third-party right.
            </p>
          </li>

          <li>
            <h2>Beta Pricing, Future Subscriptions &amp; Photo Compression Policy</h2>
            <p>
              hiplah is currently free to use during Beta. No payment is
              required to use the features made available during this period,
              and no paid subscription benefit is implied by Beta access. We
              may later transition hiplah to one or more paid subscription
              plans, introduce plan limits, or change which features are
              included in each plan. If that occurs, we will provide advance
              notice before paid plans take effect and explain the choices
              available to existing users.
            </p>
            <p>
              If a user chooses not to subscribe to a paid plan after that
              transition, original high-definition (HD) photographs may be
              compressed into lower-quality, display-optimized versions, and
              the original full-resolution files may be permanently deleted to
              manage storage costs. The user is responsible for maintaining
              separate originals before any such compression or deletion. No
              subscription, retention period, or preservation of original files
              is guaranteed unless expressly stated in a future written plan.
            </p>
          </li>

          <li>
            <h2>Termination &amp; Modifications</h2>
            <p>
              We may suspend, restrict, or terminate your account or access,
              remove or disable User Content, or discontinue any part of the
              Service at any time, with or without notice, including where we
              reasonably believe there is a Terms violation, security concern,
              legal requirement, or risk to the Service or others. You may stop
              using the Service at any time. Provisions that by their nature
              should survive termination, including ownership, licenses,
              disclaimers, liability limits, indemnification, and dispute
              terms will survive.
            </p>
            <p>
              We may update these Terms at any time. The “Last Updated” date
              identifies the current version. Material changes may be announced
              through the website, email, or another reasonable method. Continued
              use after revised Terms take effect constitutes acceptance of the
              revised Terms.
            </p>
          </li>

          <li>
            <h2>Governing Law &amp; Dispute Resolution</h2>
            <p>
              These Terms and any dispute, claim, or controversy arising out of
              or relating to them or the Service are governed by the laws of the
              Republic of Singapore, without regard to conflict-of-law rules.
              You agree that the courts of Singapore shall have exclusive
              jurisdiction over any action or proceeding arising from these
              Terms or the Service, and you waive any objection based on venue
              or inconvenient forum to the fullest extent permitted by law.
            </p>
          </li>
          <li>
            <h2>Contact</h2>
            <p>
              For account deletion, privacy requests, or questions about these
              Terms, contact{" "}
              <a href="mailto:admin@hiplah.com">admin@hiplah.com</a>.
            </p>
          </li>
        </ol>
      </main>
    </div>
  );
}
