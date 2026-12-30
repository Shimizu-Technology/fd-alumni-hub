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
          <li><strong>How the site is used.</strong> PostHog records the pages you open and what you tap, and it can replay a visit. We use it to see what works and what to fix. What you type in a form is hidden in replays.</li>
          <li><strong>Server log.</strong> Our server notes the IP address and the web address of each request it gets.</li>
          <li><strong>Game predictions.</strong> If you vote, we keep your pick with a scrambled code from your browser, so each browser gets one vote. The vote has no name or IP address on it.</li>
          <li><strong>Saved in your browser.</strong> The class year you pick, your vote code, and recent scores and schedules for when the signal is weak. PostHog also saves an ID there, partly in a cookie.</li>
          <li><strong>Other sites.</strong> Some photos load from news sites, and videos play from YouTube. Those sites can see that your browser asked for them.</li>
        </ul>
      </Band>
      <Band tight tone="wall" title="Organizers and host-class boards">
        <ul className="fd-bullets">
          <li><strong>Signing in.</strong> Clerk handles sign-in, with Google or an email code. If you use Google, Clerk gets your name and email address from Google. We keep your email address, your sign-in ID, your role, and your name if the sign-in includes it. We use them to let you in, decide what you can open, and show who made a change.</li>
          <li><strong>Change log.</strong> When an organizer changes something, we save what changed and when, with their name, email address and IP address.</li>
          <li><strong>Site use.</strong> On organizer pages, PostHog also gets your account number and role. Replays can include what is on the screen.</li>
          <li><strong>Fundraising records.</strong> Boards can enter who pledged, paid or was paid, the amounts, contact details and receipts. An organizer has to give someone access before they can open these. The public pages show totals.</li>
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
          <li>What this site saves in your browser stays until it is replaced or you clear the site’s data.</li>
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
