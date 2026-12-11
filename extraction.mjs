const foodNames = /\b(?:idl(?:i|y|is|ies)|dosas?|uttap(?:am|pam)s?|poha|upma|dal|dhal|daal|sambar|sambhar|roti(?:s)?|chapati(?:s)?|parathas?|naan|rajma|chole|pav bhaji|khich(?:di|adi)|biryani|pulao|palak paneer|paneer|dahi|curd|rice|lassi|chai|samosas?|dhokla|vada(?:s)?|rasam|sabzi|thali|appam|puttu|pesarattu)\b/i;
const foodVerb = /\b(?:ate|drank|sipped|snacked on)\b/i;
const foodPreparation = /\b(?:cooked|made|prepared|bought|ordered|packed|served|planning|will (?:eat|have)|plan to (?:eat|have))\b/i;
const activityPattern = /\b(?:walk(?:ed|ing)?|ran|run(?:ning)?|jog(?:ged|ging)?|cycl(?:ed|ing)|bik(?:ed|ing)|rode (?:a |my )?bike|gym|work(?:ed|ing)? out|workout|bench press|exercis(?:e|ed|ing)|swam|swimming|yoga|stretch(?:ed|ing)?|climb(?:ed|ing)? (?:the )?stairs|took (?:the )?stairs|went up (?:the )?stairs|play(?:ed|ing)? (?:cricket|badminton|football|kabaddi|basketball)|danc(?:ed|ing)|swept|mopped|garden(?:ed|ing))\b/i;
const categories = [
  ['meal', /\b(?:ate|had|drank|sipped|snacked on|for (?:breakfast|lunch|dinner))\b/i],
  ['activity', activityPattern],
  ['symptom', /\b(?:tightness|chest (?:pressure|discomfort|felt tight)|pain|ache|dizzy|dizziness|lightheaded(?:ness)?|headache|nausea|cough|fever|palpitations?|breathless|short(?:ness)? of breath|difficulty breathing|could(?: not|n't) breathe|fatigue|facial droop(?:ing)?|face droop(?:ed|ing)?|slurred speech|one[- ]sided (?:weakness|numbness))\b/i],
  ['medication', /\b(?:medication|medicine|meds|tablet|tablets|pill|pills|capsule|capsules|dose|prescription|inhaler|insulin|paracetamol|metformin|aspirin|\d+\s*mg)\b/i],
  ['sleep', /\b(?:slept|sleep|woke up|nap)\b/i],
  ['wellbeing', /\b(?:felt|mood|stressed|relaxed|energetic)\b/i]
];

export const kinds = categories.map(([kind]) => kind);

function isMeal(text, pattern) {
  if (foodVerb.test(text)) return true;
  if (foodPreparation.test(text)) return false;
  if (foodNames.test(text)) return true;
  return pattern.test(text) &&
    !/\bhad\s+(?:(?:a|an|some|my|no|mild|severe|brief|bad)\s+)*(?:pain|headache|fever|nausea|dizziness|tightness|cough|nap|medicine|medication|tablet|workout|walk|run|badminton|cricket|(?:an? )?appointment)\b/i.test(text);
}

function unreported(text) {
  return /^(?:what|when|where|which|why|how|do|did|does|is|are|can|could|would|should)\b.*\?$/i.test(text) ||
    /^(?:what if|suppose|imagine|if (?:i|we) )\b/i.test(text);
}

export function extract(note) {
  const clauses = note.split(/(?<=[.!?])\s+|\n+|;\s*|,\s*(?=(?:i\b|(?:later|then)\b))|\s+(?:and|then)\s+(?=(?:i\b|walked\b|ran\b|climbed\b|played\b|felt\b|slept\b|cycled\b|did yoga\b))/i);
  return clauses.flatMap(part => {
    const text = part.trim();
    if (unreported(text)) return [];
    const found = categories.filter(([kind, pattern]) => kind === 'meal' ? isMeal(text, pattern) : pattern.test(text)).map(([kind]) => kind);
    const selected = found.filter(kind =>
      (kind !== 'wellbeing' || !found.includes('symptom')) &&
      (kind !== 'symptom' || !/^(?:i\s+)?(?:had no|felt no|never felt|did not (?:have|feel)|didn't (?:have|feel)|no)\b/i.test(text)));
    return selected.map(kind => ({ kind, text, occurredOn: null }));
  });
}
