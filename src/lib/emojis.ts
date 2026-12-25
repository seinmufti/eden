export const EMOJIS = (
  "😂 🤣 😭 😅 😊 😁 😄 🙂 😉 😍 🥰 😘 😎 🤩 🥳 😜 😋 🤪 😇 🤗 " +
  "🤔 🤨 😏 🙄 😬 😳 🫣 🤭 🤫 🤐 😴 🥱 😐 😶 🫠 🙃 😢 🥺 😤 😡 " +
  "🤬 😱 😨 🤯 🥶 🥵 🤢 🤮 🤧 🤓 🤠 😈 💀 👻 👽 🤖 🤡 💩 👀 🧠 " +
  "👍 👎 👋 👏 🙌 🙏 🤝 ✌️ 🤞 🤟 👌 🤌 💪 🫶 🤷 🤦 🫡 💃 🕺 🏃 " +
  "❤️ 🧡 💛 💚 💙 💜 🖤 💔 💕 💯 ✨ 🔥 ⭐ 🎉 🎂 🎁 🎶 🎧 🎮 ⚽ " +
  "☕ 🍕 🍔 🍟 🍿 🍫 🍓 🍻 🌍 🌙 ☀️ 🌧️ ❄️ 🌈 🌸 🐶 🐱 🐸 🐢 🦄"
).split(" ");

/** Whether a message is just a few emojis, which are shown larger. */
export const onlyEmojis = (text: string) =>
  /^(?:\p{Extended_Pictographic}(?:[\u{FE0F}\u{1F3FB}-\u{1F3FF}]|\u{200D}\p{Extended_Pictographic})*\s*){1,5}$/u.test(text);
