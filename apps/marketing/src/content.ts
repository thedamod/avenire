// Every word and link on the page. Components only lay this out.

export const appUrl: string = import.meta.env.PUBLIC_APP_URL ?? "https://app.avenire.space";

export const nav = {
  links: [
    { label: "Capture", href: "#capture" },
    { label: "Brought to you", href: "#brought-to-you" },
    { label: "Ava", href: "#ava" },
    { label: "Your files", href: "#files" },
  ],
  signIn: { label: "Sign in", href: `${appUrl}/sign-in` },
  cta: { label: "Get early access", href: "#early-access" },
};

export const emailCta = {
  action: "/join",
  placeholder: "you@university.edu",
  button: "Get early access",
};

export const hero = {
  dim: ["Stop searching", "for your notes."],
  bright: "They come to you.",
  lead: "Save what you study. Ava organizes it and brings it back when you need it.",
  screenshotAlt: "Avenire notebooks, chats and tasks.",
};

export const capture = {
  id: "capture",
  dim: "One key.",
  bright: "Save what’s open.",
  aside: "Capture PDFs, tabs and videos with a single shortcut.",
  screenshotAlt: "Avenire’s Sources tab showing two calculus PDFs being captured.",
  sources: {
    title: "Web, PDFs, video and more",
    copy: "Includes arXiv, YouTube, Word, audio and Markdown.",
  },
  features: [
    { title: "Automatic filing", copy: "Related sources go into notebooks." },
    { title: "Pick up where you left off", copy: "Reopen sources in their original apps." },
  ],
};

export const broughtToYou = {
  id: "brought-to-you",
  dim: "While you’re away,",
  bright: "Ava prepares what’s next.",
  aside: "Wake up to notes, summaries and quizzes from your sources.",
  video: {
    src: "/media/ruth-cloud.mp4",
    alt: "Ava Cloud’s CartPole report alongside its study materials.",
  },
};

export const ava = {
  id: "ava",
  dim: "Ask about your material.",
  bright: "Learn with Ava.",
  aside: "Press ⌥ Space to ask from anywhere on desktop.",
  cited: {
    question: "Why does the membrane need aquaporins?",
    status: "reading Cell transport and your lab notes",
    previous: "Water moves toward the side with more dissolved solute.",
    current: "Aquaporins give water a fast, selective path through the membrane.",
    title: "Answers from your sources",
    copy: "See where an answer came from in your notes and readings.",
  },
  quiz: {
    question: "Quiz me on wave interference.",
    title: "A quiz from your material",
    copy: "Check what stuck, with explanations tied to your sources.",
  },
  explainer: {
    question: "Why do these ripples make dark lines?",
    title: "See the idea in motion",
    copy: "Explore wave interference in a ripple tank. Change the frequency and watch the pattern shift.",
  },
  screen: {
    question: "What are these dark rings around the axon?",
    title: "Ask about your screen",
    copy: "Enable screen sharing to let Ava read and annotate your desktop.",
    alt: "Ava points to the myelin sheath in an electron micrograph beside a medical illustration of a neuron.",
  },
};

export const files = {
  id: "files",
  dim: "Your library.",
  bright: "Everywhere.",
  copy: "Your captures, notes and sources are ready on desktop, web and phone.",
  rows: [
    {
      kind: "pdf",
      name: "OpenStax · Calculus Volume 1",
      meta: "openstax.org · PDF",
      suggestion: "New notebook “Calculus”",
      time: "Just now",
    },
    {
      kind: "pdf",
      name: "MIT OpenCourseWare · Single Variable Calculus",
      meta: "ocw.mit.edu · PDF",
      suggestion: "New notebook “Calculus”",
      time: "Just now",
    },
    {
      kind: "web-page",
      name: "Entropy",
      meta: "en.wikipedia.org",
      notebook: { name: "Thermodynamics", color: "pink" },
      time: "2w ago",
    },
    {
      kind: "pdf",
      name: "OpenStax · University Physics Volume 2",
      meta: "openstax.org · PDF",
      notebook: { name: "Physics", color: "blue" },
      time: "Oct 27",
    },
    {
      kind: "image",
      name: "Membrane transport diagram",
      meta: "Image",
      notebook: { name: "Cell biology", color: "teal" },
      time: "Oct 26",
    },
    {
      kind: "video",
      name: "Khan Academy · Gibbs free energy",
      meta: "khanacademy.org · Video",
      notebook: { name: "Thermodynamics", color: "pink" },
      time: "Oct 26",
    },
  ],
} as const;

export const trust = {
  heading: "You stay in charge.",
  points: [
    { title: "Approvals by default", copy: "Review Ava’s edits, moves and deletes." },
    { title: "30-day Trash", copy: "Restore deleted files for up to 30 days." },
    { title: "Signed-in pages are opt-in", copy: "Turn on capture for pages behind a login." },
  ],
};

export const finalCta = {
  id: "early-access",
  dim: "Stop searching.",
  bright: "Start studying.",
};

export const footer = {
  tagline: "Your study material, organized and brought to you.",
  columns: [
    {
      heading: "Product",
      links: [
        { label: "Capture", href: "#capture" },
        { label: "Brought to you", href: "#brought-to-you" },
        { label: "Ava", href: "#ava" },
        { label: "Your files", href: "#files" },
      ],
    },
    {
      heading: "Avenire",
      links: [
        { label: "Sign in", href: `${appUrl}/sign-in` },
        { label: "Get early access", href: "#early-access" },
        { label: "Image credits", href: "/image-credits.html" },
        { label: "Contact", href: "mailto:hello@avenire.space" },
        { label: "Privacy", href: "/privacy" },
      ],
    },
  ],
  contact: { label: "Email us", href: "mailto:hello@avenire.space" },
  copyright: "© 2026 Avenire",
};
