/** Pages that explain Stroll to people who search for something like it. Keep every line true. */
export type Guide = {
  path: string;
  link: string;
  title: string;
  description: string;
  heading: string;
  intro: string;
  sections: { heading: string; text: string[] }[];
  questions: { question: string; answer: string }[];
};

export const GUIDES = {
  strangers: {
    path: "/talk-to-strangers",
    link: "Talk to strangers",
    title: "Talk to strangers online: free stranger chat | Stroll",
    description:
      "Chat with strangers for free on Stroll. Get matched 1-on-1 by text or voice, or join a group room. No sign-up and nothing to install.",
    heading: "Talk to strangers online",
    intro:
      "Stroll is a free stranger chat in your browser. Pick a nickname, choose text or voice, and it looks for someone else who wants to talk right now.",
    sections: [
      {
        heading: "How stranger chat works here",
        text: [
          "Pick a nickname and confirm you're 18 or older. That's all it takes to come in as a guest.",
          "Choose text or voice, and Stroll pairs you with one other person who picked the same.",
          "Not a good fit? Press Next. You won't be matched with that person again for at least ten minutes.",
        ],
      },
      {
        heading: "Rather not go one-on-one?",
        text: [
          "Group rooms are open to anyone and have both voice and text. Each has its own theme, such as games, music, big questions or practising a language.",
          "You can see how many people are in a room before you join, so you can go where the talking is.",
        ],
      },
      {
        heading: "Good first lines",
        text: [
          "Ask something easy to answer: what are you listening to lately, what's the weather like where you are, or what's keeping you up tonight?",
          "Questions with a story behind them go further than \"where are you from\". Try asking about the best thing that happened this week.",
        ],
      },
      {
        heading: "Staying safe with strangers",
        text: [
          "Keep your full name, address, workplace and payment details to yourself, and never send money to someone you just met.",
          "You can block or report anyone from their name. Blocked people are never matched with you again.",
        ],
      },
    ],
    questions: [
      { question: "Is it free?", answer: "Yes. Matching, group rooms, voice and text are all free." },
      { question: "Do I need an account?", answer: "No. Guests only pick a nickname. An account is there if you want to keep your name and your friends." },
      { question: "Is it anonymous?", answer: "Other people only see the nickname you pick. Chats can be reviewed by Stroll to deal with abuse." },
      {
        question: "What if nobody is around?",
        answer: "Stroll keeps looking. Meanwhile Quiet dude, a silent character who isn't a real person, keeps you company until someone turns up.",
      },
    ],
  },
  voice: {
    path: "/random-voice-chat",
    link: "Random voice chat",
    title: "Random voice chat with strangers, free and no video | Stroll",
    description:
      "Have a real conversation with someone new. Free random voice chat in your browser with noise removal, no video and no phone number.",
    heading: "Random voice chat with strangers",
    intro:
      "Press one button and Stroll looks for another person who wants to talk out loud. It's voice only, so nobody sees your face, your room or your phone number.",
    sections: [
      {
        heading: "Why voice instead of video",
        text: [
          "You hear laughs, pauses and tone, which text leaves out, and you don't have to look camera-ready.",
          "It also works well while you cook, walk or lie in bed with the lights off.",
        ],
      },
      {
        heading: "Made for clear calls",
        text: [
          "Background noise such as fans, traffic and typing is filtered out. You can turn that off if you want to play music or whistle.",
          "You choose your microphone, set how loud you need to be to be heard, and mute yourself at any time.",
          "There's a text chat next to every call, for links and for anything that's hard to spell out loud.",
        ],
      },
      {
        heading: "One person or a group",
        text: [
          "For a 1-on-1 call, choose voice and wait to be matched. Press Next to move on to someone else.",
          "Group rooms are voice rooms too. They have a limited number of places, so there's space for everyone to speak.",
        ],
      },
    ],
    questions: [
      { question: "Are calls recorded?", answer: "No. Stroll doesn't record voice. What you type in the chat is kept for a limited time and can be reviewed." },
      { question: "Do I need an app?", answer: "No. It runs in the browser on a phone or a computer. Your browser asks for the microphone the first time." },
      { question: "Can I join without a microphone?", answer: "Yes. Choose text instead, or join a group room and use its chat." },
      { question: "How old do I have to be?", answer: "18 or older." },
    ],
  },
  omegle: {
    path: "/omegle-alternative",
    link: "Omegle alternative",
    title: "An Omegle alternative with voice, text and no video | Stroll",
    description:
      "Omegle shut down in 2023. Stroll is a free alternative for meeting strangers by voice or text, with blocking, reporting and group rooms.",
    heading: "An Omegle alternative without the video",
    intro:
      "Omegle closed in November 2023. If you miss being one click away from a conversation with a stranger, Stroll does that part, by voice or text.",
    sections: [
      {
        heading: "What's the same",
        text: [
          "You're matched at random with one other person, there's nothing to install, and you can come in without an account.",
          "When a conversation runs out, Next finds someone else.",
        ],
      },
      {
        heading: "What's different",
        text: [
          "There's no video at all. You talk or you type.",
          "People have nicknames, and you can add someone as a friend, so a good conversation doesn't have to be the only one.",
          "There are group rooms as well, for when you'd rather listen in first.",
          "You can block or report anyone from their name, and people who break the rules get banned.",
        ],
      },
      {
        heading: "Who it's for",
        text: [
          "Adults who want to talk. Stroll is for people 18 and older, and it isn't a dating app or a place for adult content.",
          "Stroll is still small, so evenings are the best time to find people.",
        ],
      },
    ],
    questions: [
      { question: "Is Stroll connected to Omegle?", answer: "No. Stroll is a separate site and has nothing to do with Omegle or the people who ran it." },
      { question: "Is there video chat?", answer: "No, only voice and text." },
      { question: "Can I talk to the same person again?", answer: "Yes, if you add each other as friends. Otherwise matches are random, and you won't get the same person back right away." },
      { question: "Does it cost anything?", answer: "No, it's free." },
    ],
  },
} satisfies Record<string, Guide>;
