// "Start here": from something built with Claude on a laptop to a project in the lab.
import { esc } from "./views.mjs";

const PROMPT = `Put my project in the Travelbase Lab.

- My project: <the folder on my laptop, e.g. ~/projects/trip-planner>
- Lab name: <e.g. trip-planner: 3-30 lowercase letters, digits, dashes>
- My GitHub username: <your username>

Clone my fork https://github.com/<your username>/lab, read its CLAUDE.md and README, and follow them.
Copy only what the app needs: no .env, keys, passwords or data files.
Run it on my laptop at /a/<lab name>/ so I can check it.
Show me the files you will push and wait for my ok before you push and open the pull request.`;

// "simon.vandeweghe@travelbase.eu" -> "Simon Vandeweghe"
const nameOf = (email) =>
  email.split("@")[0].split(/[._-]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

const adminLinks = (emails) => {
  const links = emails.map((e) => `<a href="mailto:${esc(e)}">${esc(nameOf(e))}</a>`);
  return links.length > 1 ? `${links.slice(0, -1).join(", ")} or ${links.at(-1)}` : links[0];
};

export function startBody(repoUrl, adminEmails = []) {
  const repo = esc(repoUrl);
  const ask = adminEmails.length ? `Ask ${adminLinks(adminEmails)}, the lab's admin${adminEmails.length > 1 ? "s" : ""}.` : "Ask a lab admin.";
  return `<h1>Start here</h1>
<p class="lead">Built something with Claude on your laptop? Here's how you get it on lab.travelbase.eu, so your colleagues can use it too.</p>

<h2>Once</h2>
<ol class="steps">
<li class="card"><b>Make a free GitHub account</b>
<div class="muted">Sign up at <a href="https://github.com/signup">github.com</a> with your work address.
Then switch on two-factor sign-in (Settings, then Password and authentication), so nobody can send code in your name.</div></li>
<li class="card"><b>Ask for the builder role</b>
<div class="muted">Builders are the colleagues who may put projects in the lab. ${ask} You'll see the role on <a href="/me">Profile</a> once you have it.</div></li>
<li class="card"><b>Link GitHub</b>
<div class="muted">On <a href="/me">Profile</a>, click Link GitHub. That's how the lab knows which pull requests are yours.</div></li>
<li class="card"><b>Fork the lab</b>
<div class="muted">Open the <a href="${repo}">lab repository</a> and click Fork. You now have your own copy at github.com/&lt;you&gt;/lab, and that's where Claude will work.</div></li>
</ol>

<h2>Each project</h2>
<ol class="steps" style="--start:4">
<li class="card"><b>Let Claude move it in</b>
<div class="muted">Open Claude Code, fill in the three lines below and paste it. Claude may ask you to sign in to GitHub on your laptop. Just follow along.</div>
<div class="prompt"><button type="button" class="copy" onclick="navigator.clipboard.writeText(this.nextElementSibling.textContent).then(()=>{this.textContent='Copied'})">Copy</button><pre>${esc(PROMPT)}</pre></div></li>
<li class="card"><b>Check it, then say ok</b>
<div class="muted">Claude starts your app on your laptop, so click around. Then look at the list of files it wants to send. No keys, passwords or real data in there? Say ok, and Claude opens a pull request.</div></li>
<li class="card"><b>Wait for a reviewer</b>
<div class="muted">The lab runs its checks by itself. Then a reviewer reads your code on <a href="/reviews">Reviews</a> and puts it live. You can't approve your own work.</div></li>
<li class="card"><b>Open it</b>
<div class="muted">A few minutes later it's on <code>lab.travelbase.eu/a/&lt;lab name&gt;/</code> and on the <a href="/">Board</a>.
Want to change something later? Same route: ask Claude, check, pull request, review.</div></li>
</ol>

<h2>Work safely</h2>
<div class="card warn"><b>Everything in the lab repository is public.</b> Anyone on the internet can read it, even after you delete it.</div>
<ul class="rules">
<li>Keys, passwords, tokens and <code>.env</code> files stay out. If your app needs a key, a lab admin puts it in Google Secret Manager for you.</li>
<li>Real data stays out too: no exports of bookings, travellers, customers or colleagues, not even to test with.</li>
<li>Leaked something by accident? Tell a lab admin straight away. The old version stays readable after you delete the file, so the key has to be replaced.</li>
<li>Don't build a login. The lab already signs colleagues in and tells your app who's there.</li>
<li>Stay in your own folder. The lab turns down a pull request that touches anything else.</li>
</ul>

<h2>Questions</h2>
<div class="faq">
<details class="card"><summary>What is the lab for?</summary>
<p>A safe place to try out what you build. Your app runs on our own servers, only colleagues can open it, and someone checks the code before it goes live. Does it prove useful? Then it can move to <a href="https://apps.travelbase.eu">apps.travelbase.eu</a>, where our real tools live.</p></details>

<details class="card"><summary>Why not just share it from my Claude account?</summary>
<p>That works for showing someone a single page. For a tool your colleagues use, it falls short. It sits in your personal account, nobody at Travelbase has checked it, and it can't safely use our keys or systems. If you leave, it leaves with you.</p>
<p>In the lab, Travelbase owns the project. Only colleagues who sign in with their Travelbase account can open it, and only from places we allow, like the office. A reviewer reads every change before it goes live.</p></details>

<details class="card"><summary>What is a server, and why does my app need one?</summary>
<p>A server is a computer that's always on and that other people can reach over the internet. Right now your app runs on your laptop: close the lid and it's gone, and nobody else can open it. In the lab it runs on a server, day and night, for everyone at Travelbase.</p></details>

<details class="card"><summary>What is GitHub?</summary>
<p>A website where code is kept, like Google Drive for code. It remembers every version, so you can always see who changed what, and go back. The lab keeps all its projects there.</p></details>

<details class="card"><summary>What is a fork?</summary>
<p>Your own copy of the lab on GitHub. You can change anything in it without touching the real lab. When you're happy, you ask for your change to be taken over. That request is a pull request.</p></details>

<details class="card"><summary>What is a pull request?</summary>
<p>A request to add your change to the real lab. It shows exactly what you changed, so a reviewer can read it, ask questions and then approve it. Claude makes the pull request for you.</p></details>

<details class="card"><summary>What is a key, and why can't it go in my project?</summary>
<p>A key (also called a token or API key) is a password one program uses to get into another, say to read data from Google Sheets or send a mail. Anyone who has it can do what your app can. Because the lab repository is public, a key in there is a key for the whole internet. A lab admin stores it safely and gives your app access.</p></details>

<details class="card"><summary>Do I need to understand the code?</summary>
<p>No. Claude writes it and the reviewer reads it. You check that the app does what you want, and that you're not sending anything private along.</p></details>

<details class="card"><summary>Something went wrong. Who do I ask?</summary>
<p>Ask Claude first: paste the error and ask what it means. Still stuck? ${ask}</p></details>
</div>`;
}
