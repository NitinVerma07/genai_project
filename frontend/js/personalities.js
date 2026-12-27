/**
 * personalities.js — Curated structured profiles of Indian icons.
 *
 * Landing page side panels:
 *   - Left:  Dr. A.P.J. Abdul Kalam
 *   - Right: Dr. B.R. Ambedkar
 *
 * Workspace sidebar spotlight (auto-rotates every 12 seconds):
 *   - Captain Vikram Batra
 *   - Major Sandeep Unnikrishnan
 *   - Sunil Chhetri
 *
 * Optional local image paths: drop portraits in frontend/assets/personalities/
 * and set `imagePath` to e.g. "/static/assets/personalities/kalam.jpg".
 * Leaving `imagePath: null` renders a crisp stylized emblem crest with zero 404s.
 */

export const LANDING_PERSONALITIES = {
  left: {
    id: "kalam",
    name: "Dr. A.P.J. Abdul Kalam",
    initials: "AK",
    crest: "ISRO",
    profession: "Aerospace Scientist & 11th President of India",
    achievement:
      "Led India's indigenous SLV-III satellite launch vehicle and Agni missile programmes; recipient of the Bharat Ratna.",
    sourceLabel: "Source: Wikipedia",
    sourceUrl: "https://en.wikipedia.org/wiki/A._P._J._Abdul_Kalam",
    mentorInsight:
      "Rejected from his dream Air Force pilot role, he doubled down on aerospace fundamentals and built rockets instead.",
    imagePath: null,
  },
  right: {
    id: "ambedkar",
    name: "Dr. B.R. Ambedkar",
    initials: "BA",
    crest: "LAW",
    profession: "Jurist, Economist & Architect of India's Constitution",
    achievement:
      "Chaired the Drafting Committee of the Indian Constitution after earning doctorates from Columbia University and LSE.",
    sourceLabel: "Source: Wikipedia",
    sourceUrl: "https://en.wikipedia.org/wiki/B._R._Ambedkar",
    mentorInsight:
      "Deep reading and unshakeable discipline turn even the hardest starting line into a launchpad for lasting impact.",
    imagePath: null,
  },
};

export const WORKSPACE_SPOTLIGHT_PERSONALITIES = [
  {
    id: "batra",
    name: "Captain Vikram Batra",
    initials: "VB",
    crest: "PVC",
    profession: "Indian Army Officer (13 JAK Rifles)",
    achievement:
      "Awarded the Param Vir Chakra (posthumously) for extraordinary courage during the 1999 Kargil War, including the capture of Point 4875.",
    sourceLabel: "Source: Wikipedia",
    sourceUrl: "https://en.wikipedia.org/wiki/Vikram_Batra",
    mentorInsight:
      "When pressure peaks right before an exam or interview, calm execution beats panic every single time.",
    imagePath: null,
  },
  {
    id: "sandeep",
    name: "Major Sandeep Unnikrishnan",
    initials: "SU",
    crest: "AC",
    profession: "Indian Army & NSG Commando Officer",
    achievement:
      "Awarded the Ashoka Chakra (posthumously) for leading rescue operations under extreme danger during the 2008 Mumbai attacks.",
    sourceLabel: "Source: Wikipedia",
    sourceUrl: "https://en.wikipedia.org/wiki/Sandeep_Unnikrishnan",
    mentorInsight:
      "Real preparation happens quietly before anyone watches — steady habits carry you when the moment turns tough.",
    imagePath: null,
  },
  {
    id: "chhetri",
    name: "Sunil Chhetri",
    initials: "SC",
    crest: "IND",
    profession: "Former Captain, Indian National Football Team",
    achievement:
      "India's all-time leading international goalscorer and one of the top international scorers in modern world football history.",
    sourceLabel: "Source: Wikipedia",
    sourceUrl: "https://en.wikipedia.org/wiki/Sunil_Chhetri",
    mentorInsight:
      "Longevity beats talent: showing up to do the boring reps for 15 years puts you in a league of your own.",
    imagePath: null,
  },
];

export const ACADEMIC_STAGES = [
  "Class 9-10",
  "Class 11-12",
  "Dropper (JEE/NEET/Competitive)",
  "1st Year Tier-2/3 CSE",
  "2nd Year Tier-2/3 CSE",
  "Final Year Tier-2/3 CSE",
];
