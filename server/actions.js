// POST /actions shim — every original Computer Prep Today action,
// ported logic-for-logic from server/src/actions.ts (the Muse-hosted
// original) onto the store interface in ./store.js. Return shapes, error
// messages, ordering rules and limits match the original exactly.
//
// Identity: ctx.userKey is derived server-side (validated Telegram
// initData -> "tg:<id>", or an ephemeral guest key). Args' userKey is
// NEVER trusted for tg: identities.
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const PYQ = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'pyq.json'), 'utf8'));
const BANK = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'bank.json'), 'utf8'));
const ARCHIVE = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'archive.json'), 'utf8'));
const TOPIC_NAMES = new Map(PYQ.topics);

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function bad(message) { throw new HttpError(400, message); }

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

// Deterministic shuffle (mulberry32): same seed, same order, every boot.
function seededShuffle(arr, seed) {
  let a = seed >>> 0;
  const rand = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = out[i]; out[i] = out[j]; out[j] = t;
  }
  return out;
}

// Verified-answer swaps for the Daily PYQ Quiz (12 Dec 2026): 4 questions
// in the seeded slices have wrong marked answers, so each is replaced by a
// verified spare from the remaining 184 PYQ questions. Keyed by question
// id, not by day, so the replacement holds whichever slice the question
// lands in. data/pyq.json is untouched. Spare sources: 215 WAN = Wide Area
// Network (Testbook/Wikipedia), 400 first generation = Vacuum Tube
// (Wikipedia), 53 RAM stores data temporarily (GKToday), 392 most widely
// used DBMS = Relational database (Testbook).
const DAILY_PYQ_SWAPS = new Map([
  [274, 215], // marked "Shareware" — correct is "Public domain" (Testbook).
  [287, 400], // marked "All of these" — Mozilla is the org, Firefox the browser.
  [269, 53], // marked "Motherboard" — correct is "Control unit" (Testbook).
  [190, 392], // marked "750 MB" — no 750 MB CD-ROM exists; standard is 700 MB.
  [491, 371], // owner 17 Dec: one OSI/TCP-IP question every remaining day —
              // Day 7 (18 Dec) gets Q371 Bridge = Data Link layer (OSI),
              // which fell outside the 320-question series; Day 8 already
              // has Q460 TCP/UDP = Transport layer.
  [374, 385], // owner 17 Dec: 1-2 questions from thin topics, PYQ trend
              // kept — Day 7 had no Database question; Q385 Primary key
              // replaces a weak shortcut question.
  [236, 103], // Day 8 had no Security question; Q103 Worm replaces
              // "Excel formula starts with", a repeat of Day 7's Q158.
]);


// Confidence Booster Quiz (19 Dec 2026, morning before RRB PO Mains):
// the 40 very easy questions Pawan reviewed and approved on 18 Dec night
// (Q38 = Ada Lovelace), verbatim stems/options/answers, mixed PYQ + Guidely.
// Explanations/topics are the bank's own for the same questions.
const CONFIDENCE_BOOSTER_DATE = '2026-12-19';
const CONFIDENCE_BOOSTER_QUESTIONS = [
  {
    "stem": "Who is known as the father of computers?",
    "options": [
      "Alan Turing",
      "Steve Jobs",
      "Bill Gates",
      "Charles Babbage",
      "John von Neumann"
    ],
    "answerIndex": 3,
    "explanation": "Charles Babbage is widely recognized as the \"Father of Computers.\" He designed the concept of a programmable computer and is credited with inventing the Analytical Engine, an early mechanical computer that laid the foundation for modern computing.",
    "topic": "history",
    "tag": "RRB PO Mains 2024"
  },
  {
    "stem": "The brain of any computer system is ______________.",
    "options": [
      "Motherboard",
      "Keyboard",
      "Mouse",
      "CPU",
      "Scanner"
    ],
    "answerIndex": 3,
    "explanation": "The Central Processing Unit (CPU), which houses all the circuitry required to process input, store data, and output results, is the brain of a computer.",
    "topic": "hardware",
    "tag": null
  },
  {
    "stem": "Which of the following shortcut keys is used to select all the content in a document?",
    "options": [
      "Ctrl + C",
      "Ctrl + X",
      "Ctrl + A",
      "Ctrl + S",
      "Ctrl + V"
    ],
    "answerIndex": 2,
    "explanation": "The shortcut key Ctrl + A is used to select all the content in a document, whether it’s text, images, or other elements.",
    "topic": "fundamentals",
    "tag": "RRB PO Mains 2024"
  },
  {
    "stem": "LAN stands for _______________________",
    "options": [
      "Lane Area Network",
      "Local Army Network",
      "Local Area Network",
      "Local Area Networking",
      "None of these"
    ],
    "answerIndex": 2,
    "explanation": "LAN stands for Local Area Network",
    "topic": "abbreviations",
    "tag": null
  },
  {
    "stem": "What is the shortcut key to save a document in MS Word?",
    "options": [
      "Ctrl + P",
      "Ctrl + S",
      "Ctrl + A",
      "Ctrl + Z",
      "Ctrl + X"
    ],
    "answerIndex": 1,
    "explanation": "The shortcut key Ctrl + S is used to save a document in MS Word. This command helps you quickly save any changes made to the document, ensuring that your work is not lost.",
    "topic": "ms-office",
    "tag": "RRB PO Mains 2024, 2023"
  },
  {
    "stem": "WWW stands for _________________________.",
    "options": [
      "World Wide Wizard",
      "World Wide Web",
      "Wide World Web",
      "World Wide Wonder",
      "Wonder Wide Web"
    ],
    "answerIndex": 1,
    "explanation": "WWW- World Wide web",
    "topic": "abbreviations",
    "tag": null
  },
  {
    "stem": "What is the primary function of a firewall in a computer network?",
    "options": [
      "Monitor CPU performance",
      "Block unauthorized access",
      "Increase internet speed",
      "Store data",
      "Manage software updates"
    ],
    "answerIndex": 1,
    "explanation": "A firewall is a network security system designed to block unauthorized access while permitting authorized communications.",
    "topic": "security",
    "tag": "RRB PO Mains 2024, 2020"
  },
  {
    "stem": "1 Megabyte = 1024 _______.",
    "options": [
      "Bytes",
      "Kilobytes",
      "Gigabyte",
      "Terrabyte",
      "Petabyte"
    ],
    "answerIndex": 1,
    "explanation": "1 Megabyte = 1024 Kilobytes.",
    "topic": "numbers",
    "tag": null
  },
  {
    "stem": "Which of the following is a popular open-source operating system?",
    "options": [
      "Windows",
      "macOS",
      "Linux",
      "iOS",
      "Splunk"
    ],
    "answerIndex": 2,
    "explanation": "Linux is a widely used open-source operating system. It is freely available and can be modified and distributed by anyone.",
    "topic": "os",
    "tag": "RRB PO Mains 2024"
  },
  {
    "stem": "The Octal number system uses a base of _______ and includes digits from _______.",
    "options": [
      "10, 0-9",
      "16, 0-9 and A-F",
      "2, 0-1",
      "8, 0-7",
      "8, 1-8"
    ],
    "answerIndex": 3,
    "explanation": "The Octal system is Base-8 and uses digits 0, 1, 2, 3, 4, 5, 6, and 7.",
    "topic": "numbers",
    "tag": null
  },
  {
    "stem": "In email communication, what do the terms CC and BCC stand for?",
    "options": [
      "Current Copy and Blind Copy",
      "Carbon Copy and Blind Carbon Copy",
      "Central Communication and Backup Communication",
      "Clear Copy and Backup Carbon Copy",
      "Contact Copy and Blind Contact Copy"
    ],
    "answerIndex": 1,
    "explanation": "CC (Carbon Copy) and BCC (Blind Carbon Copy) are terms used in email communication.",
    "topic": "internet",
    "tag": "RRB PO Mains 2024"
  },
  {
    "stem": "Junk E-mail is also called as __________.",
    "options": [
      "Spool",
      "Spoof",
      "Spam",
      "Hack",
      "None of these"
    ],
    "answerIndex": 2,
    "explanation": "Email spam, also known as junk email, refers to unsolicited email messages, usually sent in bulk to a large list of recipients.",
    "topic": "security",
    "tag": null
  },
  {
    "stem": "Which of the following is the shortcut key to refresh a web page?",
    "options": [
      "Ctrl + F6",
      "Ctrl + R",
      "Ctrl + F",
      "Alt + F4",
      "Shift + R"
    ],
    "answerIndex": 1,
    "explanation": "The shortcut key Ctrl + R is used to refresh or reload a web page in most web browsers.",
    "topic": "internet",
    "tag": "RRB PO Mains 2024"
  },
  {
    "stem": "Which of the following groups consists of only output devices?",
    "options": [
      "Scanner, monitor, printer",
      "Mouse, monitor, printer",
      "Keyboard, monitor, printer",
      "Monitor, printer, plotter",
      "Joystick, Plotter, Printer"
    ],
    "answerIndex": 3,
    "explanation": "The correct answer is Plotter, Printer, Monitor. Plotter, Printer, Monitor are the output devices. A scanner is an input device.",
    "topic": "hardware",
    "tag": null
  },
  {
    "stem": "From which of the following tabs in MS PowerPoint can you add a table, chart, or picture?",
    "options": [
      "Home",
      "Insert",
      "Design",
      "View",
      "Review"
    ],
    "answerIndex": 1,
    "explanation": "The Insert tab in MS PowerPoint allows users to add various elements such as tables, charts, pictures, and other media into slides.",
    "topic": "ms-office",
    "tag": "RRB PO Mains 2024"
  },
  {
    "stem": "The number of function keys in a keyboard is _____________-.",
    "options": [
      "14",
      "12",
      "13",
      "11",
      "15"
    ],
    "answerIndex": 1,
    "explanation": "PC keyboards have 12 function keys, F1 through F12. Many Apple desktop computer keyboards with a number pad have 19 function keys, F1 through F19.",
    "topic": "hardware",
    "tag": null
  },
  {
    "stem": "What is half a byte called?",
    "options": [
      "Nibble",
      "Bit",
      "Word",
      "Kilobyte",
      "Megabyte"
    ],
    "answerIndex": 0,
    "explanation": "A Nibble is half of a byte, consisting of 4 bits. A byte is made up of 8 bits, so half of that is 4 bits, which is referred to as a nibble.",
    "topic": "numbers",
    "tag": "RRB PO Mains 2024"
  },
  {
    "stem": "CD, DVD and Blue-ray discs are __________________.",
    "options": [
      "Solid state storage devices",
      "Optical storage devices",
      "Magnetic storage devices",
      "Virtual Storage Devices",
      "None of these"
    ],
    "answerIndex": 1,
    "explanation": "Optical storage devices(such as CDs, DVDs, and Blu-ray discs): Optical devices use a laser to scan the surface of a spinning disc made from metal and plastic. The disc surface is divided into tracks, with each track containing many flat areas and hollows. The flat areas are known as lands and the hollows as pits.",
    "topic": "fundamentals",
    "tag": null
  },
  {
    "stem": "What temporary storage area holds data/instructions awaiting CPU processing?",
    "options": [
      "Hard Disk Drive",
      "ROM",
      "CD-ROM",
      "RAM (Random Access Memory)",
      "Pen Drive"
    ],
    "answerIndex": 3,
    "explanation": "RAM holds the data and instructions the CPU is about to use, and loses them when power goes off.",
    "topic": "memory",
    "tag": "RRB PO Mains 2025"
  },
  {
    "stem": "C, C++, JAVA, BASIC, and COBOL are examples of ____ languages.",
    "options": [
      "Binary Language",
      "Assembly Language",
      "Machine Language",
      "High-level Language",
      "Low-Level Language"
    ],
    "answerIndex": 3,
    "explanation": "C, BASIC, COBOL, and Java are examples of high-level languages.",
    "topic": "networking",
    "tag": null
  },
  {
    "stem": "What is the full form of WAN?",
    "options": [
      "Wireless Area Network",
      "Wide Area Network",
      "Web Area Network",
      "Wired Area Network",
      "World Area Network"
    ],
    "answerIndex": 1,
    "explanation": "WAN stands for Wide Area Network. It is a telecommunications network that extends over a large geographical area for the purpose of computer networking.",
    "topic": "abbreviations",
    "tag": "RRB PO Mains 2023"
  },
  {
    "stem": "Which key combination in Google Chrome is used to open a new tab directly?",
    "options": [
      "Ctrl + N",
      "Ctrl + T",
      "Ctrl + J",
      "Ctrl + W",
      "Alt + F 4"
    ],
    "answerIndex": 1,
    "explanation": "Ctrl + T opens a new tab, while Ctrl + N opens a new window.",
    "topic": "internet",
    "tag": null
  },
  {
    "stem": "What is the full form of DBMS?",
    "options": [
      "Database Maintain System",
      "Desktop Marketing System",
      "Database Management System",
      "Durable Management System",
      "None of these"
    ],
    "answerIndex": 2,
    "explanation": "A database management system (DBMS) is system software for creating and managing databases.",
    "topic": "abbreviations",
    "tag": "RRB PO Mains 2019"
  },
  {
    "stem": "Which of the following Microsoft products is used to send and receive emails?",
    "options": [
      "Access",
      "Power point",
      "Outlook",
      "Web font",
      "Web access"
    ],
    "answerIndex": 2,
    "explanation": "",
    "topic": "banking-tech",
    "tag": null
  },
  {
    "stem": "The main webpage of a website is also known as -",
    "options": [
      "Contents Page",
      "Home Page",
      "Introduction Page",
      "First Page",
      "Icebreaker Page"
    ],
    "answerIndex": 1,
    "explanation": "A home page is the main page or the introductory page of a website, typically serving as a table of contents for the site.",
    "topic": "internet",
    "tag": "RRB PO Mains 2018"
  },
  {
    "stem": "Which type of malicious software demands payment from the user to restore access to their encrypted data?",
    "options": [
      "Spyware",
      "Ransomware",
      "Adware",
      "Rootkit",
      "Keylogger"
    ],
    "answerIndex": 1,
    "explanation": "Ransomware encrypts a victim's files, with the attacker demanding a ransom to restore access.",
    "topic": "banking-tech",
    "tag": null
  },
  {
    "stem": "What database key uniquely identifies a record within a table?",
    "options": [
      "Primary key",
      "Foreign key",
      "Secondary key",
      "Relational key",
      "None of these"
    ],
    "answerIndex": 0,
    "explanation": "Primary key is used to uniquely identify a record within a table.",
    "topic": "database",
    "tag": "RRB PO Mains 2020"
  },
  {
    "stem": "The capability of an Operating System to execute multiple programs simultaneously is known as:",
    "options": [
      "Multiprocessing",
      "Multitasking",
      "Multithreading",
      "Batch Processing",
      "Real-time Processing"
    ],
    "answerIndex": 1,
    "explanation": "Multitasking allows a single CPU to switch between tasks rapidly.",
    "topic": "os",
    "tag": null
  },
  {
    "stem": "What is the main function of the ALU?",
    "options": [
      "Store data and information for future use",
      "Monitor all computer activities",
      "Perform arithmetic and logical operations",
      "Control computer output, such as printing",
      "None of the above"
    ],
    "answerIndex": 2,
    "explanation": "ALU is an arithmetic-logic unit is the part of a central processing unit that carries out arithmetic and logic operations on the operands in computer instruction words.",
    "topic": "fundamentals",
    "tag": "RRB PO Mains 2020"
  },
  {
    "stem": "Microsoft Word, Google Chrome, and Adobe Photoshop are all examples of:",
    "options": [
      "System Software",
      "Utility Software",
      "Application Software",
      "Operating Systems",
      "None of these"
    ],
    "answerIndex": 2,
    "explanation": "Application Software allows the user to perform specific tasks (writing, browsing, editing). System software (like the OS) runs the computer.",
    "topic": "ms-office",
    "tag": null
  },
  {
    "stem": "Which of the following software is used to create and edit a document?",
    "options": [
      "MS Excel",
      "MS PowerPoint",
      "MS Word",
      "MS Access",
      "Adobe Photoshop"
    ],
    "answerIndex": 2,
    "explanation": "MS Word is a word processing software developed by Microsoft, primarily used for creating, editing, formatting, and printing documents.",
    "topic": "programming",
    "tag": "RRB PO Mains 2024"
  },
  {
    "stem": "Which memory is used to store data that is frequently accessed by the CPU to improve speed?",
    "options": [
      "Flash Memory",
      "Cache Memory",
      "Secondary Memory",
      "Auxiliary Memory",
      "Virtual Memory"
    ],
    "answerIndex": 1,
    "explanation": "Cache is a high-speed memory located between the CPU and RAM to speed up processing.",
    "topic": "memory",
    "tag": null
  },
  {
    "stem": "Which of the following is used in first generation computer?",
    "options": [
      "Integrated Circuit",
      "Vacuum Tube",
      "Transistor",
      "VLSI circuits",
      "None of these"
    ],
    "answerIndex": 1,
    "explanation": "First-generation computers used vacuum tubes.",
    "topic": "history",
    "tag": "RRB PO Mains 2019"
  },
  {
    "stem": "The shortcut key for pasting selected text/picture in MS Word is ____.",
    "options": [
      "Ctrl + C",
      "Ctrl + V",
      "Ctrl + X",
      "Ctrl + P",
      "Ctrl + S"
    ],
    "answerIndex": 1,
    "explanation": "Place your cursor where you want to paste the copied text and press Ctrl+V.",
    "topic": "ms-office",
    "tag": null
  },
  {
    "stem": "Which statement about non-volatile memory is correct?",
    "options": [
      "It loses data when the power is turned off",
      "It requires constant power to retain the information",
      "It retains data even when the power is turned off",
      "It is used for temporary data storage",
      "All of these"
    ],
    "answerIndex": 2,
    "explanation": "Non-volatile storage like hard disks, pen drives and SSDs keeps data with no power, unlike volatile RAM.",
    "topic": "memory",
    "tag": "RRB PO Mains 2024"
  },
  {
    "stem": "A ___________ is the software used for viewing pages on the web.",
    "options": [
      "Boot Disk",
      "Browser",
      "Blue Ray",
      "Bridge",
      "Buﬀer"
    ],
    "answerIndex": 1,
    "explanation": "A browser is software used for viewing pages on the web.",
    "topic": "programming",
    "tag": null
  },
  {
    "stem": "What type of telecommunications hardware allows you to access the web?",
    "options": [
      "Browser",
      "Modem",
      "FTP protocol",
      "IRC",
      "None of the above"
    ],
    "answerIndex": 1,
    "explanation": "A modem is a device or program that enables a computer to transmit data over, for example, telephone or cable lines.",
    "topic": "hardware",
    "tag": "RRB PO Mains 2022"
  },
  {
    "stem": "Who is considered the \"first computer programmer\" for creating the first algorithm?",
    "options": [
      "Charles Babbage",
      "Alan Turing",
      "Ada Lovelace",
      "Grace Hopper",
      "John von Neumann"
    ],
    "answerIndex": 2,
    "explanation": "Ada Lovelace wrote the first algorithm intended for Babbage's Analytical Engine in the 1840s.",
    "topic": "history",
    "tag": null
  },
  {
    "stem": "What is the meaning of MICR?",
    "options": [
      "Magnetic Ink Character Recognition",
      "Magnetic Intelligence Character Recognition",
      "Magnetic Information Cable Recognition",
      "Magnetic Insurance Cases Recognition",
      "None of the above"
    ],
    "answerIndex": 0,
    "explanation": "The MICR (Magnetic Ink Character Recognition) is a device that can recognize human readable characters printed on documents such as cheques using a special magnetic ink.",
    "topic": "banking-tech",
    "tag": "RRB PO Mains 2021"
  },
  {
    "stem": "Token ring, token bus, and Ethernet are examples of __________.",
    "options": [
      "LAN",
      "WAN",
      "MAN",
      "Internet",
      "Networking"
    ],
    "answerIndex": 0,
    "explanation": "LAN types include Ethernet and token rings (Local Area Network). LANs are created using the computer networking technology known as Token Ring. IBM first made it available in 1984.",
    "topic": "networking",
    "tag": null
  }
];

// RRB PO Live Quiz: one fixed start time every day (IST). Change this one
// constant to move the live quiz. The quiz runs 15 minutes from the start.
// Announced join time (20:30 IST): at this moment the agreement warning
// appears to everyone who joined. The quiz itself starts 2 minutes later
// (20:35) so late joiners still make it; 15 minutes from the start.
const DAILY_PYQ_JOIN_IST = '20:30';
const DAILY_PYQ_START_IST = '20:32';
const DAILY_PYQ_DURATION_MINUTES = 15;

// The day's live window in IST: 'upcoming' before the join time,
// 'warning' in the 2-minute grace (warning shown, quiz not yet open),
// 'live' between start and end, 'ended' after the end. Every player
// shares the same end — the quiz ends for everyone at once.
function dailyPyqWindow(date) {
  // 19 Dec 2026 Confidence Booster: poll winner 11:00 AM IST is the start;
  // the usual 2-minute warning/join phase runs 10:58-11:00.
  const booster = date === CONFIDENCE_BOOSTER_DATE;
  const joinAt = new Date(`${date}T${booster ? '10:58' : DAILY_PYQ_JOIN_IST}:00+05:30`);
  const startAt = new Date(`${date}T${booster ? '11:00' : DAILY_PYQ_START_IST}:00+05:30`);
  const endAt = new Date(startAt.getTime() + DAILY_PYQ_DURATION_MINUTES * 60 * 1000);
  const now = Date.now();
  return {
    joinAt, startAt, endAt,
    status: now < joinAt.getTime() ? 'upcoming'
      : now < startAt.getTime() ? 'warning'
      : now < endAt.getTime() ? 'live' : 'ended',
  };
}

// 0-based day index of a Daily PYQ date (2026-12-12 = day 0); throws 404
// outside the 12–19 Dec 2026 series.
function dailyPyqDayIndex(date) {
  const day = Math.floor((new Date(`${date}T00:00:00+05:30`) - new Date('2026-12-12T00:00:00+05:30')) / 86400000);
  if (!Number.isInteger(day) || day < 0 || day > 7) {
    throw new HttpError(404, 'The Daily PYQ Quiz runs 12–19 Dec 2026.');
  }
  return day;
}

// All-time leaderboard rank per user (same points as the leaderboard's
// All time tab: every attempt's score summed, except live quizzes).
// Joiners in the top 3 wear their crown in the joiners list too.
async function allTimeRanks(store) {
  const allAttempts = await store.listAttempts({});
  const pointsByKey = new Map();
  for (const a of allAttempts) {
    if (a.kind === 'live') continue;
    pointsByKey.set(a.userKey, (pointsByKey.get(a.userKey) || 0) + a.score);
  }
  const ranked = [...pointsByKey.entries()]
    .filter(([, points]) => points > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return new Map(ranked.map(([k], i) => [k, i + 1]));
}

// Lobby joins, keyed so one mechanism serves every lobby: the Daily PYQ
// lobby for a date ('daily-pyq:2026-12-13') and each admin-set live quiz
// ('live:42'). Joiners come back newest first.
async function lobbyPayload(store, lobbyKey, userKey) {
  const rows = await store.listLobbyJoins(lobbyKey);
  const profiles = await profileMap(store);
  const ranks = await allTimeRanks(store);
  // A deleted account's lobby row must not linger: only joiners who still
  // have a profile are shown (and counted).
  const live = rows.filter((r) => profiles.has(r.userKey));
  return {
    joined: userKey ? live.some((r) => r.userKey === userKey) : false,
    count: live.length,
    joiners: live.map((r) => ({
      name: (profiles.get(r.userKey) || {}).name || 'Learner',
      avatar: (profiles.get(r.userKey) || {}).avatar ?? null,
      joinedAt: new Date(r.joinedAt).toISOString(),
      isMe: userKey ? r.userKey === userKey : false,
      rank: ranks.get(r.userKey) ?? null,
    })),
  };
}

// Original pollOptions(): the channel poll carried only 4 of 5 Guidely
// options; serve those same 4 (see original actions.ts for full rationale).
function pollOptions(q) {
  const explanations = q.options.map((_, i) => (q.optionExplanations && q.optionExplanations[i]) || '');
  if (q.options.length <= 4) {
    return { options: q.options, answerIndex: q.answerIndex, optionExplanations: explanations };
  }
  const uncovered = q.options.map((_, i) => i).filter((i) => !(explanations[i] || '').trim());
  let drop = -1;
  const onlyUncovered = uncovered[0];
  if (uncovered.length === 1 && onlyUncovered !== undefined && onlyUncovered !== q.answerIndex) {
    drop = onlyUncovered;
  } else {
    for (let i = q.options.length - 1; i >= 0; i--) {
      if (i !== q.answerIndex) { drop = i; break; }
    }
  }
  const keep = q.options.map((_, i) => i).filter((i) => i !== drop);
  return {
    options: keep.map((i) => q.options[i]),
    answerIndex: keep.indexOf(q.answerIndex),
    optionExplanations: keep.map((i) => explanations[i]),
  };
}

function likeIdOf(userKey) {
  return crypto.createHash('sha256').update(String(userKey)).digest('hex').slice(0, 16);
}
function istDate(d) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
}
function istDateTimeLabel(d) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short',
    hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(d);
}
function istDateLabel(d) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
  }).format(d);
}

const USERNAME_CHANGE_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
function nextUsernameChangeAt(user) {
  if (!user.username || !user.usernameChangedAt) return null;
  const next = new Date(new Date(user.usernameChangedAt).getTime() + USERNAME_CHANGE_INTERVAL_MS);
  return next.getTime() > Date.now() ? next : null;
}

async function ensureUser(store, userKey, displayName) {
  await store.insertUserIgnore(userKey, displayName);
  if (displayName) {
    const u = await store.getUser(userKey);
    if (u && u.displayName === '') await store.updateUser(userKey, { displayName });
  }
}

async function userStats(store, userKey) {
  const rows = await store.listAttempts({ userKey });
  const days = new Set(rows.map((r) => istDate(r.createdAt)));
  let streak = 0;
  const cursor = new Date();
  if (!days.has(istDate(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (days.has(istDate(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return {
    totalAttempts: rows.length,
    totalAnswered: rows.reduce((s, r) => s + r.total, 0),
    totalCorrect: rows.reduce((s, r) => s + r.score, 0),
    streak,
    recent: rows.map((r) => ({
      id: r.id, kind: r.kind, refKey: r.refKey, title: r.title,
      score: r.score, total: r.total, date: istDate(r.createdAt),
    })),
  };
}

const AVATAR_IDS = Array.from({ length: 16 }, (_, i) => `dp-${String(i + 1).padStart(2, '0')}`);
const ADMIN_USER_KEYS = new Set(['tg:5095439879', 'tg:8622918244']);
function isAdminUser(userKey) { return ADMIN_USER_KEYS.has(userKey); }
function requireAdmin(userKey) {
  if (!isAdminUser(userKey)) throw new HttpError(403, 'Admin access belongs to the channel owner only.');
}

// Daily PYQ Live Quiz publish gate: draft (unpublished) by default.
// Admins always pass; everyone else is blocked from the quiz until the
// owner publishes it from the admin panel.
async function dailyPyqPublished(store) {
  // 19 Dec Confidence Booster starts as a fresh DRAFT: only Pawan pressing
  // Publish in the admin panel (which sets this key) makes it live.
  if (istDate(new Date()) === CONFIDENCE_BOOSTER_DATE) {
    return (await store.getSetting('confidenceBoosterPublished2026-12-19')) === 'true';
  }
  // Published unless an admin explicitly unpublished (setting 'false').
  return (await store.getSetting('dailyPyqPublished')) !== 'false';
}
async function requireDailyPyqPublished(ctx) {
  if (isAdminUser(ctx.userKey)) return;
  if (!(await dailyPyqPublished(ctx.store))) {
    throw new HttpError(403, 'This live quiz is not published yet.');
  }
}

async function liveQuizSummaries(store, userKey, sinceMs) {
  const rows = await store.listLive();
  const liveAttempts = await store.listAttempts({ kind: 'live' });
  const now = Date.now();
  const out = [];
  for (const row of rows) {
    if (new Date(row.startsAt).getTime() < sinceMs) continue;
    const mine = liveAttempts.filter((a) => a.refKey === String(row.id));
    const myScores = mine.filter((a) => a.userKey === userKey).map((a) => a.score);
    out.push({
      id: row.id, title: row.title, startsAt: new Date(row.startsAt).toISOString(),
      questionCount: row.questions.length,
      // Timed live quiz (null = no timer, the original untimed behaviour).
      durationMinutes: row.durationMinutes ?? null,
      state: new Date(row.startsAt).getTime() > now ? 'upcoming' : 'open',
      myBest: myScores.length > 0 ? Math.max(...myScores) : null,
      players: new Set(mine.map((a) => a.userKey)).size,
    });
    if (out.length >= 5) break;
  }
  return out;
}

// ---- validation helpers (mirror the original zod schemas) ----
function reqString(v, { min = 0, max = Infinity, trim = false, pattern = null, name = 'value' } = {}) {
  if (typeof v !== 'string') bad(`Invalid ${name}.`);
  const s = trim ? v.trim() : v;
  if (s.length < min || s.length > max) bad(`Invalid ${name}.`);
  if (pattern && !pattern.test(s)) bad(`Invalid ${name}.`);
  return s;
}
function optString(v, def, opts = {}) {
  if (v === undefined) return def;
  return reqString(v, opts);
}
function reqInt(v, { min = -Infinity, max = Infinity, name = 'value' } = {}) {
  if (!Number.isInteger(v) || v < min || v > max) bad(`Invalid ${name}.`);
  return v;
}
function reqArray(v, { min = 0, max = Infinity, name = 'value' } = {}) {
  if (!Array.isArray(v) || v.length < min || v.length > max) bad(`Invalid ${name}.`);
  return v;
}
function quizQuestionInput(q) {
  if (!q || typeof q !== 'object') bad('Invalid question.');
  return {
    id: q.id === null || q.id === undefined ? null : reqInt(q.id, { name: 'question id' }),
    stem: reqString(q.stem, { max: 10000, name: 'question' }),
    options: reqArray(q.options, { min: 1, max: 10, name: 'options' }).map((o) => reqString(o, { max: 2000, name: 'option' })),
    answerIndex: reqInt(q.answerIndex, { min: 0, max: 20, name: 'answerIndex' }),
    explanation: optString(q.explanation, '', { max: 10000, name: 'explanation' }),
    optionExplanations: (q.optionExplanations === undefined ? [] :
      reqArray(q.optionExplanations, { max: 10, name: 'optionExplanations' })
        .map((o) => reqString(o, { max: 4000, name: 'option explanation' }))),
    topic: optString(q.topic, '', { max: 200, name: 'topic' }),
    tag: q.tag === undefined || q.tag === null ? null : reqString(q.tag, { max: 200, name: 'tag' }),
  };
}

// Flagged questions (14 Dec 2026): the three reasons the report popup
// offers, and the quiz kinds a report can come from (the client's
// screen.kind, which is also the question's source label).
const REPORT_REASONS = new Set(['incorrect_question', 'incorrect_answer', 'formatting']);
const REPORT_SOURCES = new Set(['daily', 'topic', 'pyq', 'live', 'daily-pyq']);
const REPORT_REASON_LABELS = {
  incorrect_question: 'Incorrect question',
  incorrect_answer: 'Incorrect answer or explanation',
  formatting: 'Formatting or other issue',
};

// One flagged-question group is (source, stem): the same stem in the PYQ
// bank and the Guidely bank are different questions, so the source is
// part of the key. Stems are matched case-insensitively, whitespace
// collapsed, so a reworded duplicate still groups with its original.
function reportGroupKey(args) {
  const source = reqString(args.source, { name: 'source' });
  if (!REPORT_SOURCES.has(source)) bad('Invalid source.');
  const stem = reqString(args.stem, { trim: true, min: 1, max: 10000, name: 'question' });
  return { source, stem };
}
function groupQuestionReports(rows) {
  const normStem = (s) => s.replace(/^\s*\d+[\.\)]\s*/, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const byKey = new Map();
  for (const r of rows) {
    const key = `${r.source}\n${normStem(r.stem)}`;
    let g = byKey.get(key);
    if (!g) {
      // Rows arrive newest first, so the first row's status is the
      // group's latest verdict; it only changes below if an older
      // report is still open (re-flagged after resolve/dismiss).
      g = { source: r.source, topic: r.topic || '', stem: r.stem, options: r.options,
        answerIndex: r.answerIndex, totalFlags: 0, reporters: new Set(),
        reasonCounts: { incorrect_question: 0, incorrect_answer: 0, formatting: 0 },
        latestAt: null, status: r.status || 'open', hasOpen: r.status === 'open', reports: [] };
      byKey.set(key, g);
    }
    g.totalFlags++;
    g.reporters.add(r.userKey);
    // Per-report date (newest first — rows arrive newest first) for the
    // on-demand /api/admin/flagged dump.
    g.reports.push({ createdAt: new Date(r.createdAt).toISOString(), reason: r.reason });
    if (g.reasonCounts[r.reason] !== undefined) g.reasonCounts[r.reason]++;
    const at = new Date(r.createdAt).getTime();
    if (!g.latestAt || at > new Date(g.latestAt).getTime()) g.latestAt = new Date(r.createdAt).toISOString();
    if (r.status === 'open') g.hasOpen = true;
  }
  // A group reads open while ANY of its reports is still open — a
  // re-flag after resolve puts it back on the owner's to-do list.
  const out = [...byKey.values()].map((g) => ({
    source: g.source, topic: g.topic, stem: g.stem, options: g.options,
    answerIndex: g.answerIndex, totalFlags: g.totalFlags, reporters: g.reporters.size,
    reasonCounts: g.reasonCounts, latestAt: g.latestAt,
    status: g.hasOpen ? 'open' : g.status, reports: g.reports,
  }));
  out.sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1)
    || new Date(b.latestAt) - new Date(a.latestAt));
  return out;
}

// ---- seed (original seedInitialContent logic) ----
async function seedInitialContent(store) {
  const existingGuidely = await store.listQuestions({ source: 'guidely' });
  const pyqSeeded = (await store.countQuestions('pyq')) > 0;
  // Match stored rows to data-file questions by normalised stem, so stem
  // clean-ups in the data files update the row instead of duplicating it.
  const normStem = (s) => s.replace(/^\s*\d+[\.\)]\s*/, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const storedByStem = new Map(existingGuidely.map((r) => [normStem(r.stem), r]));
  const bankByStem = new Map(BANK.questions.map((q) => [normStem(q.stem), q]));
  const toInsert = [];
  // Insert any PYQ file question whose stem is missing from the database,
  // on EVERY boot (not only the first seed). The old code inserted PYQ
  // rows only when the table was empty, so after the 14 Dec 2026 rewords
  // the purge deleted 12 reworded rows and nothing put the new versions
  // back — the live bank fell to 492 instead of 504. Mirrors the bank
  // loop below: first seed still inserts all 504, later boots only the
  // missing ones.
  const storedPyqStems = new Set((pyqSeeded ? await store.listQuestions({ source: 'pyq' }) : []).map((r) => normStem(r.stem)));
  for (const q of PYQ.questions) {
    if (storedPyqStems.has(normStem(q.stem))) continue;
    toInsert.push({ source: 'pyq', topic: q.topic, stem: q.stem, options: q.options,
      answerIndex: q.answerIndex, explanation: q.explanation, year: q.year, tag: q.tag, setRef: null });
  }
  let inserted = 0;
  for (const q of BANK.questions) {
    if (storedByStem.has(normStem(q.stem))) continue;
    inserted++;
    toInsert.push({ source: 'guidely', topic: q.topic, stem: q.stem, options: q.options,
      answerIndex: q.answerIndex, explanation: q.explanation, year: null, tag: null, setRef: q.setRef });
  }
  if (toInsert.length) await store.insertQuestions(toInsert);
  // Sync stored questions with the data files, so option/answer fixes in
  // data/*.json reach the live database on the next boot.
  const pyqByStem = new Map(PYQ.questions.map((q) => [normStem(q.stem), q]));
  const bankByRef = new Map(BANK.questions.map((q) => [`${q.setRef}|${normStem(q.stem)}`, q]));
  const existingPyq = pyqSeeded ? await store.listQuestions({ source: 'pyq' }) : [];
  for (const [rows, byStem] of [[existingGuidely, bankByStem], [existingPyq, pyqByStem]]) {
    for (const row of rows) {
      const fixed = (row.setRef && bankByRef.get(`${row.setRef}|${normStem(row.stem)}`))
        || byStem.get(normStem(row.stem));
      if (!fixed) continue;
      const same = row.stem === fixed.stem
        && row.answerIndex === fixed.answerIndex
        && row.options.length === fixed.options.length
        && row.options.every((o, i) => o === fixed.options[i]);
      if (!same) await store.updateQuestion(row.id, fixed.options, fixed.answerIndex, fixed.stem);
    }
  }
  // Orphan purge (owner's word, 14 Dec 2026): delete stored bank rows
  // whose stem matches NO data-file question. These are leftovers of bad
  // extractions whose stems were later fixed in the files — the stem-based
  // sync above cannot match them, so they stay wrong in the database
  // forever while their clean versions sit beside them as duplicates
  // (e.g. Computer Fundamentals showed 279 questions instead of 277).
  // The clean versions were inserted by the loop above, so nothing is
  // lost by deleting the orphans. Runs on every boot; harmless once gone.
  // Matching is PER SOURCE: a PYQ row must match a PYQ file question and
  // a guidely row must match a bank file question. Cross-source matching
  // kept the old Q197 PYQ row alive (its stem also exists as a Guidely
  // bank question) while its reworded version was never inserted.
  let purged = 0;
  try {
    const pyqFileStems = new Set(PYQ.questions.map((q) => normStem(q.stem)));
    const bankFileStems = new Set(BANK.questions.map((q) => normStem(q.stem)));
    for (const [rows, fileStems, label] of [[existingGuidely, bankFileStems, 'bank'], [existingPyq, pyqFileStems, 'PYQ']]) {
      for (const row of rows) {
        if (!fileStems.has(normStem(row.stem))) {
          await store.deleteQuestion(row.id);
          purged++;
          console.log(`[seed] orphan ${label} row deleted:`, row.id, '|', row.topic, '|', String(row.stem).slice(0, 60));
        }
      }
    }
  } catch (e) {
    console.error('[seed] orphan purge skipped:', e.message);
  }
  for (const [date, qs] of Object.entries(ARCHIVE.days)) {
    await store.upsertDaily(date, qs);
  }
  // The one-off demo quiz ("Demo Quiz — result test", 12 Dec 2026) was
  // removed permanently at the owner's word: the seed that re-inserted it
  // on every server boot used to bring it back after each deploy, even
  // after he deleted it from the admin panel. No demo seed lives here
  // anymore — do not re-add one without his explicit word.
  // One-time cleanup: a row seeded by an earlier boot may still sit in
  // the production database, so delete it (and its attempts) on boot.
  // Harmless once gone — the lookup simply finds nothing.
  try {
    const live = await store.listLive();
    for (const r of live.filter((x) => x.title === 'Demo Quiz — result test')) {
      await store.deleteLive(r.id);
      await store.deleteAttempts('live', String(r.id));
      console.log('[seed] demo quiz row deleted:', r.id);
    }
  } catch (e) {
    console.error('[seed] demo quiz cleanup skipped:', e.message);
  }
  return {
    seeded: inserted > 0 || !pyqSeeded,
    questions: await store.countQuestions(),
    archiveDays: await store.countDaily(),
    purged,
  };
}

// Attempted/wrong counts for a board entry, from the attempt's stored
// payload (questions + picks). Null when the attempt predates payloads —
// the board row then falls back to the plain correct count.
function attemptCounts(a) {
  const parsed = typeof a.payload === 'string' ? safeParse(a.payload) : a.payload;
  if (!parsed || !Array.isArray(parsed.picks) || !Array.isArray(parsed.questions)) {
    return { attempted: null, wrong: null };
  }
  return {
    attempted: parsed.picks.filter((p) => p >= 0).length,
    wrong: parsed.picks.filter((p, i) => p >= 0 && p !== parsed.questions[i]?.answerIndex).length,
  };
}

// Daily PYQ marks (RRB PO Mains Computer: +0.5 per correct, −0.125 per
// wrong, 20 marks for 40 questions). No payload (no wrong count) falls
// back to correct-count × 0.5.
function dailyPyqMarks(points, wrong) {
  return Math.max(0, points * 0.5 - (wrong ?? 0) * 0.125);
}

// Live-quiz board only: attempts made inside the live window, plus a
// 10-minute grace for late auto-submits. Practice runs after the window
// stay in Recent Practice / personal best, but never join the live board
// — otherwise the posted Top 10 and the in-app board drift apart.
const DAILY_PYQ_BOARD_GRACE_MINUTES = 10;
function dailyPyqLiveAttempts(attempts, refKey) {
  const w = dailyPyqWindow(refKey);
  const from = w.startAt.getTime();
  const to = w.endAt.getTime() + DAILY_PYQ_BOARD_GRACE_MINUTES * 60 * 1000;
  return attempts.filter((a) => {
    const t = new Date(a.createdAt).getTime();
    return t >= from && t <= to;
  });
}

// Per-quiz board: one standing per learner.
// LIVE quiz kinds (daily-pyq, live): only the FIRST attempt counts —
// the first attempt decides the rank, re-attempts never move it.
// Every other kind (daily, topic, pyq): the LATEST attempt counts —
// a re-attempt replaces the previous standing with the new marks, so
// the rank can go up or down with the new score.
const LIVE_BOARD_KINDS = new Set(['daily-pyq', 'live']);
function quizBoard(attempts, profileByKey, userKey, limit, includeZero = false, kind) {
  const firstByKey = new Map();
  const liveKind = LIVE_BOARD_KINDS.has(kind);
  const chronological = [...attempts].sort(
    (a, b) => (new Date(a.createdAt) - new Date(b.createdAt)) || (a.id - b.id));
  for (const a of chronological) {
    // Live kinds keep the earliest attempt; other kinds keep the latest.
    if (liveKind && firstByKey.has(a.userKey)) continue;
    firstByKey.set(a.userKey, {
      points: a.score, at: new Date(a.createdAt).getTime(), ...attemptCounts(a),
    });
  }
  // Daily PYQ ranks by MARKS (0.5 / −0.125), not by correct-answer count:
  // ranking by count lets a player with more wrong answers outrank one
  // with higher marks. Every other kind has no negative marking, so
  // points (correct count) stay the ranking key there.
  const isDailyPyq = kind === 'daily-pyq';
  const keyOf = (v) => (isDailyPyq ? dailyPyqMarks(v.points, v.wrong) : v.points);
  const ranked = [...firstByKey.entries()]
    .map(([k, v]) => ({ userKey: k, points: v.points, at: v.at,
      attempted: v.attempted, wrong: v.wrong,
      marks: isDailyPyq ? keyOf(v) : null }))
    .filter((r) => includeZero || r.points > 0)
    .sort((a, b) => keyOf(b) - keyOf(a) || a.at - b.at || a.userKey.localeCompare(b.userKey));
  const myIndex = ranked.findIndex((r) => r.userKey === userKey);
  // Percentile: share of this quiz's players (zero scores included)
  // the learner outscored — first attempt for live kinds, latest
  // attempt otherwise. Sole player = 100th percentile.
  const allFirst = [...firstByKey.values()];
  const myFirst = firstByKey.get(userKey);
  let percentile = null;
  if (myFirst) {
    if (allFirst.length <= 1) percentile = 100;
    else {
      const below = allFirst.filter((v) => keyOf(v) < keyOf(myFirst)).length;
      percentile = Math.round((below / (allFirst.length - 1)) * 1000) / 10;
    }
  }
  return {
    entries: ranked.slice(0, limit).map((r, i) => ({
      rank: i + 1,
      name: (profileByKey.get(r.userKey) || {}).name || 'Learner',
      avatar: (profileByKey.get(r.userKey) || {}).avatar ?? null,
      points: r.points,
      marks: r.marks,
      attempted: r.attempted,
      wrong: r.wrong,
      isMe: r.userKey === userKey,
    })),
    myStanding: {
      rank: myIndex >= 0 ? myIndex + 1 : null,
      points: (firstByKey.get(userKey) || {}).points ?? 0,
      marks: myFirst ? keyOf(myFirst) : null,
      percentile,
      players: allFirst.length,
    },
  };
}

async function profileMap(store) {
  const allUsers = await store.listUsers();
  return new Map(allUsers.map((u) => [u.userKey,
    { name: u.username || u.displayName || 'Learner', avatar: u.avatar ?? null }]));
}

// ctx: { store, userKey, displayName, isGuest }
const actions = {
  async seedInitialContent(ctx) {
    requireAdmin(ctx.userKey);
    return seedInitialContent(ctx.store);
  },

  async getHome(ctx) {
    const { store, userKey } = ctx;
    await ensureUser(store, userKey, ctx.displayName);
    const user = await store.getUser(userKey);
    const stats = await userStats(store, userKey);
    const days = await store.listDaily();
    const dailyAttempts = await store.listAttempts({ userKey, kind: 'daily' });
    const bestByDate = new Map();
    for (const a of dailyAttempts) {
      const prev = bestByDate.get(a.refKey);
      if (prev === undefined || a.score > prev) bestByDate.set(a.refKey, a.score);
    }
    const archiveDates = days.map((d) => ({
      date: d.quizDate, count: d.questions.length,
      bestScore: bestByDate.get(d.quizDate) ?? null,
    }));
    const guidely = await store.listQuestions({ source: 'guidely' });
    const topicCounts = new Map();
    for (const q of guidely) topicCounts.set(q.topic, (topicCounts.get(q.topic) || 0) + 1);
    const attemptedRows = (await store.listProgress({ userKey })).filter((p) => p.status === 'answered');
    const attemptedCounts = new Map();
    for (const p of attemptedRows) attemptedCounts.set(p.topic, (attemptedCounts.get(p.topic) || 0) + 1);
    const topics = PYQ.topics
      .map(([slug, name]) => ({
        slug, name,
        count: topicCounts.get(slug) || 0,
        attempted: attemptedCounts.get(slug) || 0,
      }))
      .filter((t) => t.count > 0)
      .sort((a, b) => b.count - a.count);
    const total = await store.countQuestions('pyq');
    const dailyPyqAttempts = await store.listAttempts({ userKey, kind: 'daily-pyq' });
    const dailyPyqBest = {};
    for (const a of dailyPyqAttempts) {
      const prev = dailyPyqBest[a.refKey];
      if (prev === undefined || a.score > prev) dailyPyqBest[a.refKey] = a.score;
    }
    const pyqAttempts = await store.listAttempts({ userKey, kind: 'pyq' });
    const bestBySet = {};
    for (const a of pyqAttempts) {
      const prev = bestBySet[a.refKey];
      if (prev === undefined || a.score > prev) bestBySet[a.refKey] = a.score;
    }
    const savedTheme = user && user.theme === 'dark' ? 'dark'
      : user && user.theme === 'light' ? 'light' : null;
    const nextChange = user ? nextUsernameChangeAt(user) : null;
    return {
      displayName: (user && user.displayName) || ctx.displayName,
      username: (user && user.username) ?? null,
      usernameNextChangeAt: nextChange ? nextChange.toISOString() : null,
      avatar: (user && user.avatar) ?? null,
      theme: savedTheme,
      isAdmin: isAdminUser(userKey),
      liveQuizzes: await liveQuizSummaries(store, userKey, Date.now() - 24 * 60 * 60 * 1000),
      stats, archiveDates, topics,
      pyq: { total, sets20: Math.ceil(total / 20), sets40: Math.ceil(total / 40), bestBySet },
      dailyPyq: { bestByDate: dailyPyqBest, published: await dailyPyqPublished(store) },
    };
  },

  async setUsername(ctx, args) {
    const username = reqString(args.username, { trim: true, min: 1, max: 40, name: 'username' });
    const { store, userKey } = ctx;
    await ensureUser(store, userKey, ctx.displayName);
    const user = await store.getUser(userKey);
    if (!user || !user.avatar) {
      throw new HttpError(400, 'Please choose a DP first — tap any face below.');
    }
    if (user && user.username !== username) {
      const next = nextUsernameChangeAt(user);
      if (next) {
        throw new HttpError(400,
          `Username can be changed only once a week. You last changed it recently — you can change it again on ${istDateLabel(next)}.`);
      }
      await store.updateUser(userKey, { username, usernameChangedAt: new Date() });
    }
    const nextAfter = user
      ? nextUsernameChangeAt({
          username,
          usernameChangedAt: user.username !== username ? new Date() : user.usernameChangedAt,
        })
      : null;
    return { username, usernameNextChangeAt: nextAfter ? nextAfter.toISOString() : null };
  },

  async setAvatar(ctx, args) {
    if (!AVATAR_IDS.includes(args.avatar)) bad('Unknown avatar');
    await ensureUser(ctx.store, ctx.userKey, ctx.displayName);
    await ctx.store.updateUser(ctx.userKey, { avatar: args.avatar });
    return { avatar: args.avatar };
  },

  async setTheme(ctx, args) {
    if (args.theme !== 'light' && args.theme !== 'dark') bad('Invalid theme.');
    await ensureUser(ctx.store, ctx.userKey, ctx.displayName);
    await ctx.store.updateUser(ctx.userKey, { theme: args.theme });
    return { theme: args.theme };
  },

  async getDailyQuiz(ctx, args) {
    const date = reqString(args.date, { pattern: /^\d{4}-\d{2}-\d{2}$/, name: 'date' });
    const row = await ctx.store.getDaily(date);
    if (!row) throw new HttpError(404, `No quiz archived for ${date} yet.`);
    return {
      date,
      questions: row.questions.map((q) => {
        const poll = pollOptions(q);
        return {
          id: null, stem: q.stem, options: poll.options, answerIndex: poll.answerIndex,
          explanation: q.explanation, optionExplanations: poll.optionExplanations,
          topic: TOPIC_NAMES.get(q.topic) || q.topic, tag: null,
        };
      }),
    };
  },

  async getTopicQuiz(ctx, args) {
    const topic = reqString(args.topic, { min: 1, max: 40, name: 'topic' });
    const count = args.count === undefined ? 10 : reqInt(args.count, { min: 1, max: 30, name: 'count' });
    const { store, userKey } = ctx;
    await ensureUser(store, userKey, ctx.displayName);
    const rows = await store.listQuestions({ source: 'guidely', topic });
    if (rows.length === 0) throw new HttpError(404, 'No questions found for this topic yet.');
    const progress = await store.listProgress({ userKey, topic });
    const statusById = new Map(progress.map((p) => [p.questionId, p.status]));
    const skipped = rows.filter((r) => statusById.get(r.id) === 'skipped');
    const fresh = rows.filter((r) => !statusById.has(r.id));
    const answered = rows.filter((r) => statusById.get(r.id) === 'answered');
    const picked = [...shuffle(skipped), ...shuffle(fresh), ...shuffle(answered)].slice(0, count);
    return {
      topic,
      topicName: TOPIC_NAMES.get(topic) || topic,
      attempted: answered.length,
      total: rows.length,
      questions: picked.map((q) => ({
        id: q.id, stem: q.stem, options: q.options, answerIndex: q.answerIndex,
        explanation: q.explanation, optionExplanations: [],
        topic: TOPIC_NAMES.get(q.topic) || q.topic, tag: null,
      })),
    };
  },

  async getPyqSet(ctx, args) {
    if (args.size !== 20 && args.size !== 40) bad('Invalid size.');
    const setIndex = reqInt(args.setIndex, { min: 0, max: 100, name: 'setIndex' });
    const rows = await ctx.store.listQuestions({ source: 'pyq' });
    const setCount = Math.ceil(rows.length / args.size);
    if (setIndex >= setCount) throw new HttpError(404, 'That PYQ set does not exist.');
    const slice = shuffle(rows).slice(0, args.size);
    return {
      size: args.size, setIndex, setCount,
      questions: slice.map((q) => ({
        id: null, stem: q.stem, options: q.options, answerIndex: q.answerIndex,
        explanation: q.explanation, optionExplanations: [],
        topic: TOPIC_NAMES.get(q.topic) || q.topic, tag: q.tag,
      })),
    };
  },

  // Daily 40 PYQ Quiz (12–19 Dec 2026): RRB PO Mains Computer Knowledge
  // pattern — 40 questions, 20 marks (0.5 each), 15 minutes, −0.25 per
  // wrong answer. One seeded shuffle of the whole 504-question bank; day N
  // (0-based from 2026-12-12) serves slice [N*40, N*40+40) — no repeats
  // across the 8 days, and the same date always serves the same 40.
  // Swaps live in DAILY_PYQ_SWAPS at module scope (see above); data/pyq.json
  // is untouched.
  async getDailyPyq(ctx, args) {
    const date = reqString(args.date, { pattern: /^\d{4}-\d{2}-\d{2}$/, name: 'date' });
    await requireDailyPyqPublished(ctx);
    const day = dailyPyqDayIndex(date);
    const window = dailyPyqWindow(date);
    // The day's set must not be playable before its live window starts —
    // otherwise anyone could open it early and attempt tonight's quiz
    // hours ahead (e.g. from the Archive). Admins (the owner, for a
    // pre-check) are exempt; the live open itself fetches at/after
    // startAt, and post-window practice stays allowed.
    if (!isAdminUser(ctx.userKey) && (window.status === 'upcoming' || window.status === 'warning')) {
      throw new HttpError(403, 'This live quiz has not started yet.');
    }
    const ordered = seededShuffle(
      [...PYQ.questions].sort((a, b) => a.id - b.id), 20261212);
    const slice = date === CONFIDENCE_BOOSTER_DATE
      ? CONFIDENCE_BOOSTER_QUESTIONS
      : ordered.slice(day * 40, day * 40 + 40).map((q) => {
        const spareId = DAILY_PYQ_SWAPS.get(q.id);
        return spareId === undefined ? q : (PYQ.questions.find((s) => s.id === spareId) || q);
      });
    return {
      date, day: day + 1,
      title: date === CONFIDENCE_BOOSTER_DATE ? 'Confidence Booster Quiz' : 'RRB PO Computer Awareness',
      joinAt: window.joinAt.toISOString(),
      startAt: window.startAt.toISOString(),
      endAt: window.endAt.toISOString(),
      status: window.status,
      questions: slice.map((q) => ({
        id: null, stem: q.stem, options: q.options, answerIndex: q.answerIndex,
        explanation: q.explanation, optionExplanations: [],
        topic: TOPIC_NAMES.get(q.topic) || q.topic, tag: q.tag,
      })),
    };
  },

  // RRB PO Live Quiz lobby: the day's start/end times, whether the quiz
  // is upcoming / live / ended, and the joiners list (newest first) with
  // a live count. Polled every ~10s while the lobby is open. No identity
  // needed to look; joining needs one.
  async getDailyPyqLobby(ctx, args) {
    const date = reqString(args.date, { pattern: /^\d{4}-\d{2}-\d{2}$/, name: 'date' });
    await requireDailyPyqPublished(ctx);
    const day = dailyPyqDayIndex(date);
    const window = dailyPyqWindow(date);
    const lobby = await lobbyPayload(ctx.store, `daily-pyq:${date}`, ctx.userKey);
    return {
      date, day: day + 1,
      joinAt: window.joinAt.toISOString(),
      startAt: window.startAt.toISOString(),
      endAt: window.endAt.toISOString(),
      status: window.status,
      ...lobby,
    };
  },

  // Registers the caller for today's live quiz. Joining twice is a
  // no-op; the lobby payload comes back so the list updates at once.
  async joinDailyPyq(ctx, args) {
    const date = reqString(args.date, { pattern: /^\d{4}-\d{2}-\d{2}$/, name: 'date' });
    await requireDailyPyqPublished(ctx);
    const day = dailyPyqDayIndex(date);
    const window = dailyPyqWindow(date);
    const { store, userKey } = ctx;
    await ensureUser(store, userKey, ctx.displayName);
    await store.joinLobby(`daily-pyq:${date}`, userKey);
    const lobby = await lobbyPayload(store, `daily-pyq:${date}`, userKey);
    return {
      date, day: day + 1,
      joinAt: window.joinAt.toISOString(),
      startAt: window.startAt.toISOString(),
      endAt: window.endAt.toISOString(),
      status: window.status,
      ...lobby,
    };
  },

  // Admin-set live quiz lobby: same joiners list + live count as the
  // Daily PYQ lobby, for the quiz the owner set.
  async getLiveQuizLobby(ctx, args) {
    const id = reqInt(args.id, { min: 1, name: 'id' });
    const quiz = await ctx.store.getLive(id);
    if (!quiz) throw new HttpError(404, 'That live quiz does not exist.');
    const lobby = await lobbyPayload(ctx.store, `live:${id}`, ctx.userKey);
    return {
      id, title: quiz.title,
      startsAt: new Date(quiz.startsAt).toISOString(),
      durationMinutes: quiz.durationMinutes ?? null,
      state: new Date(quiz.startsAt).getTime() > Date.now() ? 'upcoming' : 'open',
      ...lobby,
    };
  },

  // Registers the caller for an admin-set live quiz.
  async joinLiveQuiz(ctx, args) {
    const id = reqInt(args.id, { min: 1, name: 'id' });
    const { store, userKey } = ctx;
    await ensureUser(store, userKey, ctx.displayName);
    const quiz = await store.getLive(id);
    if (!quiz) throw new HttpError(404, 'That live quiz does not exist.');
    await store.joinLobby(`live:${id}`, userKey);
    const lobby = await lobbyPayload(store, `live:${id}`, userKey);
    return { id, ...lobby };
  },

  async recordAttempt(ctx, args) {
    if (!['daily', 'topic', 'pyq', 'live', 'daily-pyq'].includes(args.kind)) bad('Invalid kind.');
    // A draft Daily PYQ quiz must not collect scores either — a crafted
    // client could otherwise submit results without ever seeing questions.
    if (args.kind === 'daily-pyq') await requireDailyPyqPublished(ctx);
    const refKey = reqString(args.refKey, { min: 1, max: 40, name: 'refKey' });
    const title = reqString(args.title, { min: 1, max: 120, name: 'title' });
    const score = reqInt(args.score, { min: 0, max: 500, name: 'score' });
    const total = reqInt(args.total, { min: 1, max: 500, name: 'total' });
    let questionResults;
    if (args.questionResults !== undefined) {
      questionResults = reqArray(args.questionResults, { max: 30, name: 'questionResults' })
        .map((r) => ({
          id: reqInt(r && r.id, { min: 1, name: 'question id' }),
          answered: !!(r && r.answered),
        }));
    }
    let payload;
    if (args.payload !== undefined) {
      if (!args.payload || typeof args.payload !== 'object') bad('Invalid payload.');
      payload = {
        questions: reqArray(args.payload.questions, { max: 100, name: 'questions' }).map(quizQuestionInput),
        picks: reqArray(args.payload.picks, { max: 100, name: 'picks' })
          .map((p) => reqInt(p, { min: -1, max: 20, name: 'pick' })),
      };
    }
    const { store, userKey } = ctx;
    await ensureUser(store, userKey, ctx.displayName);
    await store.insertAttempt({
      userKey, kind: args.kind, refKey, title,
      score: Math.min(score, total), total, payload: payload || null,
    });
    if (args.kind === 'topic' && questionResults && questionResults.length > 0) {
      const bankRows = await store.listQuestions({ source: 'guidely', topic: refKey });
      const topicById = new Map(bankRows.map((r) => [r.id, r.topic]));
      const existing = await store.listProgress({ userKey });
      const statusById = new Map(existing.map((p) => [p.questionId, p.status]));
      for (const r of questionResults) {
        const topic = topicById.get(r.id);
        if (!topic) continue;
        if (statusById.get(r.id) === 'answered' && !r.answered) continue;
        await store.upsertProgress({
          userKey, questionId: r.id, topic,
          status: r.answered ? 'answered' : 'skipped',
        });
      }
    }
    return { stats: await userStats(store, userKey) };
  },

  async getSolution(ctx, args) {
    if (!['daily', 'topic', 'pyq', 'live', 'daily-pyq'].includes(args.kind)) bad('Invalid kind.');
    if (args.kind === 'daily-pyq') await requireDailyPyqPublished(ctx);
    const refKey = reqString(args.refKey, { min: 1, max: 40, name: 'refKey' });
    const { store, userKey } = ctx;
    await ensureUser(store, userKey, ctx.displayName);
    const rows = (await store.listAttempts({ userKey, kind: args.kind, refKey }))
      .sort((a, b) => (new Date(b.createdAt) - new Date(a.createdAt)) || (b.id - a.id));
    for (const row of rows) {
      if (!row.payload) continue;
      const parsed = typeof row.payload === 'string' ? safeParse(row.payload) : row.payload;
      if (parsed && Array.isArray(parsed.questions) && Array.isArray(parsed.picks)) {
        return { solution: { title: row.title, score: row.score, total: row.total,
          questions: parsed.questions, picks: parsed.picks } };
      }
    }
    return { solution: null };
  },

  async toggleLike(ctx, args) {
    const { store, userKey } = ctx;
    await ensureUser(store, userKey, ctx.displayName);
    const likeId = reqString(args.likeId, { trim: true, min: 1, max: 64, name: 'likeId' });
    const users = await store.listUsers();
    const target = users.find((u) => likeIdOf(u.userKey) === likeId);
    if (!target) bad('That learner was not found.');
    if (target.userKey === userKey) bad('You cannot like yourself.');
    const result = await store.toggleLike(userKey, target.userKey);
    return { likeId, liked: result.liked, likes: result.count };
  },

  async getLeaderboard(ctx) {
    const { store, userKey } = ctx;
    await ensureUser(store, userKey, ctx.displayName);
    const allAttempts = await store.listAttempts({});
    const profiles = await profileMap(store);
    const allLikes = await store.listLikes();
    const likeCount = new Map();
    const likedByMe = new Set();
    for (const l of allLikes) {
      likeCount.set(l.targetKey, (likeCount.get(l.targetKey) || 0) + 1);
      if (l.likerKey === userKey) likedByMe.add(l.targetKey);
    }
    const today = istDate(new Date());
    const parts = today.split('-').map(Number);
    const todayDate = new Date(parts[0], parts[1] - 1, parts[2]);
    const monday = new Date(todayDate);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const mondayStr = istDate(monday);
    const inPeriod = (dateStr, period) =>
      period === 'total' || (period === 'weekly' ? dateStr >= mondayStr : dateStr === today);
    const board = (period) => {
      const pointsByKey = new Map();
      for (const a of allAttempts) {
        if (a.kind === 'live') continue;
        if (!inPeriod(istDate(a.createdAt), period)) continue;
        pointsByKey.set(a.userKey, (pointsByKey.get(a.userKey) || 0) + a.score);
      }
      const ranked = [...pointsByKey.entries()]
        .map(([k, points]) => ({ userKey: k, points }))
        .filter((r) => r.points > 0)
        .sort((a, b) => b.points - a.points || a.userKey.localeCompare(b.userKey));
      const myIndex = ranked.findIndex((r) => r.userKey === userKey);
      return {
        top: ranked.slice(0, 20).map((r, i) => ({
          rank: i + 1,
          name: (profiles.get(r.userKey) || {}).name || 'Learner',
          avatar: (profiles.get(r.userKey) || {}).avatar ?? null,
          points: r.points, isMe: r.userKey === userKey,
          likeId: likeIdOf(r.userKey),
          likes: likeCount.get(r.userKey) || 0,
          likedByMe: likedByMe.has(r.userKey),
        })),
        mine: { rank: myIndex >= 0 ? myIndex + 1 : null, points: pointsByKey.get(userKey) || 0 },
      };
    };
    const daily = board('daily'); const weekly = board('weekly'); const total = board('total');
    return { daily: daily.top, weekly: weekly.top, total: total.top,
      myStanding: { daily: daily.mine, weekly: weekly.mine, total: total.mine } };
  },

  async createLiveQuiz(ctx, args) {
    requireAdmin(ctx.userKey);
    const title = reqString(args.title, { trim: true, min: 1, max: 80, name: 'title' });
    const startsAtRaw = reqString(args.startsAt, { min: 1, max: 40, name: 'startsAt' });
    const questions = reqArray(args.questions, { min: 1, max: 30, name: 'questions' }).map((q) => {
      if (!q || typeof q !== 'object') bad('Invalid question.');
      return {
        stem: reqString(q.stem, { trim: true, min: 1, max: 500, name: 'question' }),
        options: reqArray(q.options, { min: 2, max: 5, name: 'options' })
          .map((o) => reqString(o, { trim: true, min: 1, max: 200, name: 'option' })),
        answerIndex: reqInt(q.answerIndex, { min: 0, max: 4, name: 'answerIndex' }),
        explanation: optString(q.explanation, '', { trim: true, max: 1000, name: 'explanation' }),
      };
    });
    const startsAt = new Date(startsAtRaw);
    if (Number.isNaN(startsAt.getTime())) bad('That start time is not a valid date and time.');
    for (const q of questions) {
      if (q.answerIndex >= q.options.length) bad('Every question needs its correct answer marked.');
    }
    // Optional countdown in minutes (null = no timer, the original
    // untimed behaviour). The client turns it into a shared deadline
    // (startsAt + duration) for the quiz timer and auto-submit.
    const durationMinutes = args.durationMinutes === undefined || args.durationMinutes === null
      ? null
      : reqInt(args.durationMinutes, { min: 1, max: 180, name: 'durationMinutes' });
    await ensureUser(ctx.store, ctx.userKey, ctx.displayName);
    const id = await ctx.store.insertLive({ title, startsAt, questions, durationMinutes });
    return { id, title, startsAt: startsAt.toISOString(), durationMinutes };
  },

  async listAdminLiveQuizzes(ctx) {
    requireAdmin(ctx.userKey);
    const rows = (await ctx.store.listLive())
      .sort((a, b) => new Date(b.startsAt) - new Date(a.startsAt));
    const liveAttempts = await ctx.store.listAttempts({ kind: 'live' });
    const now = Date.now();
    return {
      quizzes: rows.map((row) => {
        const mine = liveAttempts.filter((a) => a.refKey === String(row.id));
        const myScores = mine.filter((a) => a.userKey === ctx.userKey).map((a) => a.score);
        return {
          id: row.id, title: row.title, startsAt: new Date(row.startsAt).toISOString(),
          questionCount: row.questions.length,
          durationMinutes: row.durationMinutes ?? null,
          state: new Date(row.startsAt).getTime() > now ? 'upcoming' : 'open',
          myBest: myScores.length > 0 ? Math.max(...myScores) : null,
          players: new Set(mine.map((a) => a.userKey)).size,
          attempts: mine.length,
        };
      }),
    };
  },

  async deleteLiveQuiz(ctx, args) {
    requireAdmin(ctx.userKey);
    const id = reqInt(args.id, { min: 1, name: 'id' });
    await ctx.store.deleteLive(id);
    await ctx.store.deleteAttempts('live', String(id));
    return { deleted: true, id };
  },

  // Daily PYQ Live Quiz publish gate (owner only): flip the quiz between
  // draft (only admins can see or play it) and published (everyone).
  // Default is draft — getSetting returns null until the owner sets it.
  async setDailyPyqPublished(ctx, args) {
    requireAdmin(ctx.userKey);
    if (typeof args.published !== 'boolean') bad('Invalid published.');
    await ctx.store.setSetting('dailyPyqPublished', args.published ? 'true' : 'false');
    await ctx.store.setSetting('confidenceBoosterPublished2026-12-19', args.published ? 'true' : 'false');
    return { published: args.published };
  },

  // Daily PYQ lobby reset (owner only): remove everyone from today's
  // joiners list (accounts themselves are untouched — they can join again
  // from 20:30). Used to clear early joins made before the Next button
  // was time-gated.
  async clearDailyPyqLobby(ctx, args) {
    requireAdmin(ctx.userKey);
    const date = reqString(args.date, { pattern: /^\d{4}-\d{2}-\d{2}$/, name: 'date' });
    const before = await ctx.store.listLobbyJoins(`daily-pyq:${date}`);
    await ctx.store.clearLobbyJoins(`daily-pyq:${date}`);
    return { cleared: before.length, date };
  },

  // Admin user moderation (owner only): list IDs, reset an offensive
  // username (scores kept, user must set up again), or delete an ID
  // completely (scores, progress and saved questions go too).
  async adminListUsers(ctx) {
    requireAdmin(ctx.userKey);
    const users = await ctx.store.listUsers();
    return {
      users: users
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map((u) => ({
          userKey: u.userKey,
          username: u.username || null,
          displayName: u.displayName || '',
          avatar: u.avatar || null,
          createdAt: new Date(u.createdAt).toISOString(),
          isAdmin: isAdminUser(u.userKey),
        })),
    };
  },

  async adminResetUsername(ctx, args) {
    requireAdmin(ctx.userKey);
    const userKey = reqString(args.targetUserKey, { trim: true, min: 1, max: 80, name: 'targetUserKey' });
    if (isAdminUser(userKey)) bad('Admin IDs cannot be reset.');
    const user = await ctx.store.getUser(userKey);
    if (!user) throw new HttpError(404, 'That user does not exist.');
    await ctx.store.updateUser(userKey, { username: null, usernameChangedAt: null });
    return { reset: true, userKey };
  },

  async adminDeleteUser(ctx, args) {
    requireAdmin(ctx.userKey);
    const userKey = reqString(args.targetUserKey, { trim: true, min: 1, max: 80, name: 'targetUserKey' });
    if (isAdminUser(userKey)) bad('Admin IDs cannot be deleted.');
    const user = await ctx.store.getUser(userKey);
    if (!user) throw new HttpError(404, 'That user does not exist.');
    await ctx.store.deleteUserData(userKey);
    return { deleted: true, userKey };
  },

  async getLiveQuiz(ctx, args) {
    const id = reqInt(args.id, { min: 1, name: 'id' });
    const row = await ctx.store.getLive(id);
    if (!row) throw new HttpError(404, 'That live quiz does not exist.');
    if (new Date(row.startsAt).getTime() > Date.now()) {
      throw new HttpError(400,
        `This quiz opens on ${istDateTimeLabel(new Date(row.startsAt))} IST. Please come back then!`);
    }
    return {
      id: row.id, title: row.title, startsAt: new Date(row.startsAt).toISOString(),
      durationMinutes: row.durationMinutes ?? null,
      questions: row.questions.map((q) => ({
        id: null, stem: q.stem, options: q.options, answerIndex: q.answerIndex,
        explanation: q.explanation, optionExplanations: [], topic: 'Live Quiz', tag: null,
      })),
    };
  },

  async getLiveLeaderboard(ctx, args) {
    const id = reqInt(args.id, { min: 1, name: 'id' });
    const { store, userKey } = ctx;
    await ensureUser(store, userKey, ctx.displayName);
    const quiz = await store.getLive(id);
    if (!quiz) throw new HttpError(404, 'That live quiz does not exist.');
    const attempts = await store.listAttempts({ kind: 'live', refKey: String(id) });
    const profiles = await profileMap(store);
    const board = quizBoard(attempts, profiles, userKey, 20, false, 'live');
    return { title: quiz.title, total: quiz.questions.length,
      entries: board.entries, myStanding: board.myStanding };
  },

  async getDailyLeaderboard(ctx, args) {
    const date = reqString(args.date, { min: 10, max: 10, name: 'date' });
    const { store, userKey } = ctx;
    await ensureUser(store, userKey, ctx.displayName);
    const quiz = await store.getDaily(date);
    const attempts = await store.listAttempts({ kind: 'daily', refKey: date });
    const stored = quiz ? quiz.questions.length : 0;
    const total = stored || attempts.reduce((m, a) => Math.max(m, a.total), 0);
    const profiles = await profileMap(store);
    const board = quizBoard(attempts, profiles, userKey, 10, false, 'daily');
    return { total, entries: board.entries, myStanding: board.myStanding };
  },

  // Top 10 + rank + percentile for any quiz (daily/topic/pyq/live),
  // first attempt per learner for live kinds, latest attempt per
  // learner for all other kinds — shown on every result screen.
  async getQuizBoard(ctx, args) {
    if (!['daily', 'topic', 'pyq', 'live', 'daily-pyq'].includes(args.kind)) bad('Invalid kind.');
    if (args.kind === 'daily-pyq') await requireDailyPyqPublished(ctx);
    const refKey = reqString(args.refKey, { min: 1, max: 40, name: 'refKey' });
    const { store, userKey } = ctx;
    await ensureUser(store, userKey, ctx.displayName);
    let attempts = await store.listAttempts({ kind: args.kind, refKey });
    // Daily PYQ board: live-window attempts only (see dailyPyqLiveAttempts).
    if (args.kind === 'daily-pyq') attempts = dailyPyqLiveAttempts(attempts, refKey);
    const total = attempts.reduce((m, a) => Math.max(m, a.total), 0);
    const profiles = await profileMap(store);
    const board = quizBoard(attempts, profiles, userKey, 10, false, args.kind);
    // Full list of everyone who attempted (zero scorers included), so the
    // result page can show all names below the Top 10.
    const full = quizBoard(attempts, profiles, userKey, 500, true, args.kind);
    return { total, entries: board.entries, allEntries: full.entries, myStanding: board.myStanding };
  },

  // One past attempt in full (Recent Practice tap): score, stored
  // questions + picks for the Solution view, and that quiz's Top 10
  // board with the learner's rank and percentile.
  async getAttemptDetail(ctx, args) {
    const attemptId = reqInt(args.attemptId, { min: 1, name: 'attemptId' });
    const { store, userKey } = ctx;
    await ensureUser(store, userKey, ctx.displayName);
    const mine = await store.listAttempts({ userKey });
    const attempt = mine.find((a) => a.id === attemptId);
    if (!attempt) throw new HttpError(404, 'That attempt does not exist.');
    let attempts = await store.listAttempts({ kind: attempt.kind, refKey: attempt.refKey });
    if (attempt.kind === 'daily-pyq') attempts = dailyPyqLiveAttempts(attempts, attempt.refKey);
    const profiles = await profileMap(store);
    const board = quizBoard(attempts, profiles, userKey, 10, false, attempt.kind);
    return {
      id: attempt.id,
      kind: attempt.kind,
      refKey: attempt.refKey,
      title: attempt.title,
      score: attempt.score,
      total: attempt.total,
      date: istDate(attempt.createdAt),
      questions: attempt.payload ? attempt.payload.questions : null,
      picks: attempt.payload ? attempt.payload.picks : null,
      board: { total: attempt.total, entries: board.entries, myStanding: board.myStanding },
    };
  },

  async toggleSavedQuestion(ctx, args) {
    if (!args.question || typeof args.question !== 'object') bad('Invalid question.');
    const q = args.question;
    const question = {
      stem: reqString(q.stem, { trim: true, min: 1, max: 2000, name: 'question' }),
      options: reqArray(q.options, { min: 2, max: 6, name: 'options' })
        .map((o) => reqString(o, { max: 500, name: 'option' })),
      answerIndex: reqInt(q.answerIndex, { min: 0, max: 5, name: 'answerIndex' }),
      explanation: optString(q.explanation, '', { max: 4000, name: 'explanation' }),
      optionExplanations: (q.optionExplanations === undefined ? [] :
        reqArray(q.optionExplanations, { max: 6, name: 'optionExplanations' })
          .map((o) => reqString(o, { max: 1000, name: 'option explanation' }))),
      topic: optString(q.topic, '', { max: 120, name: 'topic' }),
      tag: q.tag === undefined || q.tag === null ? null : reqString(q.tag, { max: 120, name: 'tag' }),
    };
    const sourceLabel = optString(args.sourceLabel, '', { trim: true, max: 120, name: 'sourceLabel' });
    const { store, userKey } = ctx;
    await ensureUser(store, userKey, ctx.displayName);
    const existing = await store.findSaved(userKey, question.stem);
    if (existing) await store.deleteSaved(existing.id);
    else await store.insertSaved({ userKey, stem: question.stem, question, sourceLabel });
    return { saved: !existing, count: await store.countSaved(userKey) };
  },

  async listSavedQuestions(ctx) {
    const { store, userKey } = ctx;
    await ensureUser(store, userKey, ctx.displayName);
    const rows = await store.listSaved(userKey);
    return {
      saved: rows.map((r) => {
        const q = r.question;
        return {
          id: r.id,
          savedAt: new Date(r.createdAt).toISOString(),
          sourceLabel: r.sourceLabel,
          question: {
            id: null, stem: q.stem, options: q.options, answerIndex: q.answerIndex,
            explanation: q.explanation,
            optionExplanations: q.options.map((_, i) => (q.optionExplanations && q.optionExplanations[i]) || ''),
            topic: q.topic, tag: q.tag,
          },
        };
      }),
    };
  },

  async removeSavedQuestion(ctx, args) {
    const id = reqInt(args.id, { min: 1, name: 'id' });
    await ensureUser(ctx.store, ctx.userKey, ctx.displayName);
    await ctx.store.deleteSavedOwned(id, ctx.userKey);
    return { removed: true };
  },

  // Flagged questions (14 Dec 2026): a learner flags a question they
  // think is wrong, with one of three reasons. One report per (user,
  // source, stem) — re-flagging the same question only updates the
  // reason, never a second row. The question is stored as a full
  // snapshot (stem, options, answer) so the admin list stays readable
  // even if the bank later changes.
  async reportQuestion(ctx, args) {
    const reason = reqString(args.reason, { name: 'reason' });
    if (!REPORT_REASONS.has(reason)) bad('Invalid reason.');
    const source = reqString(args.source, { name: 'source' });
    if (!REPORT_SOURCES.has(source)) bad('Invalid source.');
    if (!args.question || typeof args.question !== 'object') bad('Invalid question.');
    const q = quizQuestionInput(args.question);
    const questionId = args.questionId === undefined || args.questionId === null
      ? null : reqInt(args.questionId, { min: 1, name: 'question id' });
    const { store, userKey } = ctx;
    await ensureUser(store, userKey, ctx.displayName);
    await store.upsertReport({
      userKey, source, questionId, stem: q.stem, options: q.options,
      answerIndex: q.answerIndex, topic: q.topic, reason,
    });
    return { reported: true, reason };
  },

  // The stems the caller has flagged (for the Reported state on the
  // flag button). Reasons included so the sheet can pre-select theirs.
  async listMyReports(ctx) {
    const rows = await ctx.store.listMyReports(ctx.userKey);
    return {
      reported: rows.map((r) => ({ stem: r.stem, source: r.source, reason: r.reason })),
    };
  },

  // Admin only: every flagged question, grouped by (source, stem), open
  // groups first, newest flag first. The group carries the question
  // snapshot (options + marked answer) and per-reason counts.
  async listReports(ctx) {
    requireAdmin(ctx.userKey);
    const rows = await ctx.store.listReports();
    return { groups: groupQuestionReports(rows) };
  },

  // Admin only: mark every open report on one flagged question resolved
  // (fixed) or dismissed (no correction needed). Returns how many rows
  // changed; already-settled groups change none.
  async resolveReport(ctx, args) {
    requireAdmin(ctx.userKey);
    const { source, stem } = reportGroupKey(args);
    const updated = await ctx.store.setReportStatus(source, stem, 'resolved');
    return { updated, status: 'resolved' };
  },

  async dismissReport(ctx, args) {
    requireAdmin(ctx.userKey);
    const { source, stem } = reportGroupKey(args);
    const updated = await ctx.store.setReportStatus(source, stem, 'dismissed');
    return { updated, status: 'dismissed' };
  },

  async saveDailyArchive(ctx, args) {
    requireAdmin(ctx.userKey);
    const date = reqString(args.date, { pattern: /^\d{4}-\d{2}-\d{2}$/, name: 'date' });
    const questions = reqArray(args.questions, { min: 1, max: 20, name: 'questions' }).map((q) => {
      if (!q || typeof q !== 'object') bad('Invalid question.');
      const options = reqArray(q.options, { min: 2, max: 6, name: 'options' })
        .map((o) => reqString(o, { min: 1, name: 'option' }));
      const answerIndex = reqInt(q.answerIndex, { min: 0, max: 5, name: 'answerIndex' });
      const out = {
        stem: reqString(q.stem, { min: 1, name: 'question' }),
        options,
        answerIndex: Math.min(answerIndex, options.length - 1),
        explanation: optString(q.explanation, '', { name: 'explanation' }),
        topic: optString(q.topic, 'fundamentals', { name: 'topic' }),
        time: optString(q.time, '', { name: 'time' }),
      };
      if (q.optionExplanations !== undefined) {
        const per = reqArray(q.optionExplanations, { max: 6, name: 'optionExplanations' })
          .map((o) => reqString(o, { max: 1000, name: 'option explanation' }));
        out.optionExplanations = options.map((_, i) => per[i] || '');
      }
      return out;
    });
    await ctx.store.upsertDaily(date, questions);
    return { saved: true, date, count: questions.length };
  },

  // Original spawned a Muse agent task to build the day's archive. On
  // Railway there is no agent: the daily archive is updated by editing
  // data/archive.json (scripts/merge-daily-archive.py) and redeploying.
  // This action therefore only reports whether today is already archived.
  async refreshDailyArchive(ctx) {
    const date = istDate(new Date());
    await ctx.store.getDaily(date);
    return { started: false, date };
  },
};

function safeParse(s) { try { return JSON.parse(s); } catch (_) { return null; } }

module.exports = { actions, seedInitialContent, HttpError, pollOptions, istDate, quizBoard, firstAttemptBoard: quizBoard, dailyPyqLiveAttempts, groupQuestionReports, REPORT_REASON_LABELS };
