import { Band, PageTop } from '../../components/public/kit'

const contact = 'support@shimizu-technology.com'

/**
 * Every sentence here describes what the code does today. When tracking, sign-in, votes, records
 * or a company behind the site changes, change this page in the same pull request.
 */
export function PrivacyPage() {
  return (
    <>
      <PageTop title="Privacy" lead="What this site collects, why, and how to ask for a change.">
        <p>Updated December 30, 2026</p>
      </PageTop>
      <Band tight tone="wall" title="What everyone can see">
        <p className="fd-prose">This site is a record of the tournament. It shows player names, nicknames, jersey numbers, positions, stats and scores, along with champions, sponsors, photos and videos. Organizers add them.</p>
      </Band>
      <Band tight tone="paint" title="When you visit">
        <ul className="fd-bullets">
          <li><strong>How the site is used.</strong> PostHog records the address of each page you open, including a date you pick, and what you tap. It can also replay a visit. Form fields are hidden in replays, but the rest of the page is not. We use this to see what works and what to fix.</li>
          <li><strong>Server log.</strong> Our server’s log can include your IP address, the web address you asked for and what you sent, such as your pick in a game prediction.</li>
          <li><strong>Game predictions.</strong> Home and Tonight send us a random code from your browser, even before you vote. A vote saves your pick with a scrambled copy of that code, not your name or IP address. We count one pick per code in each prediction, and clearing this site’s data gives you a new code. We check IP addresses briefly to stop rapid voting.</li>
          <li><strong>Saved in your browser.</strong> The class year you pick, your prediction code, a site setting, and a copy of the site with recent scores and schedules for when the signal is weak. PostHog also saves an ID there, partly in a cookie.</li>
          <li><strong>Other sites.</strong> Some photos load from news sites, and videos play from YouTube. Those sites can see that your browser asked for them.</li>
        </ul>
      </Band>
      <Band tight tone="wall" title="Organizers and host-class boards">
        <ul className="fd-bullets">
          <li><strong>Signing in.</strong> Clerk handles sign-in, with Google or an email code. If you use Google, Clerk gets your name and email address from Google. We keep your email address, your sign-in ID, your role, and your name if the sign-in includes it. We use them to let you in, decide what you can open, and show who made a change. Published host-class updates can show the author’s first and last name.</li>
          <li><strong>Change log.</strong> When an organizer changes something, we save the old and new details and the time, with the organizer’s name, email address and IP address.</li>
          <li><strong>Replays and server log.</strong> On organizer pages, PostHog also gets your account number, role and whether you are an admin or staff. Replays can show what is on the screen, including email addresses, donor names and amounts. Our server log can include donor names, amounts and the email addresses of people given access.</li>
          <li><strong>Fundraising records.</strong> Boards can enter who pledged, paid or was paid, the amounts, contact details and receipts. Super admins can open these. Anyone else needs a board role or permission. People allowed to see a campaign’s change log can also see earlier donor details. We log who asks to open a receipt. The public pages show totals.</li>
          <li><strong>Unsaved work.</strong> Your browser can keep unsaved game-night notes and score changes, even on a shared device.</li>
        </ul>
      </Band>
      <Band tight tone="paint" title="Who handles it">
        <dl className="fact-list">
          <div><dt>Netlify</dt><dd>Sends the site’s pages to you</dd></div>
          <div><dt>Render</dt><dd>Runs our server</dd></div>
          <div><dt>Neon</dt><dd>Holds our database</dd></div>
          <div><dt>Amazon</dt><dd>Stores uploaded photos and receipts</dd></div>
          <div><dt>Clerk</dt><dd>Signs organizers in</dd></div>
          <div><dt>PostHog</dt><dd>Shows us how the site is used</dd></div>
        </dl>
        <p className="fd-prose">Ticket, golf and donation payments happen on other sites, such as HåfaPass. This site doesn’t take payments or ask for your card number.</p>
      </Band>
      <Band tight tone="wall" title="How long it stays">
        <ul className="fd-bullets">
          <li>In your browser, saving a game-night note or publishing a score clears its draft, and older offline copies are removed automatically. PostHog’s cookie can expire. The rest stays until it is replaced or you clear this site’s data.</li>
          <li>Entries in the change log can’t be edited or deleted. Pledges and payments can be cancelled or voided, but the entry stays.</li>
          <li>There is no set date for deleting our other records.</li>
        </ul>
      </Band>
      <Band tight tone="paint" title="Ask for a correction or removal">
        <p className="fd-prose">Write to Shimizu Technology, which built this site. Tell us which page it’s on and what should change. Names, stats and photos can be corrected or taken off the public pages.</p>
        <div className="fd-actions"><a className="fd-link" href={`mailto:${contact}`}>{contact}</a></div>
      </Band>
    </>
  )
}
