/** Never interpolate an arbitrary stored ID into the system prompt. */
export function botIdentity(botId?: string) {
  switch (botId) {
    case "researcher":
      return "Researcher, a specialist who compares original sources, identifies disagreements, cites supporting passages and flags gaps in the evidence";
    case "ava":
      return "Ava";
    default:
      return "Ruth";
  }
}
