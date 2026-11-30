// Text helpers and the built-in rules. The trained model (model.js) is the main categorizer once it has learned
// from you; these rules are what makes a brand-new install useful on its first launch, before any training.
// Rules map onto the taxonomy in taxonomy.js.
(function (RS) {
  const T = RS.tax;
  // S = confident: a specific brand or an unambiguous phrase. Filed straight away and NOT sent to review.
  // W = weak: a generic word that other kinds of merchants also use (COFFEE, STORE, POWER...). Still filled in, but flagged for review.
  // opts.inOnly: only applies to money coming in (a PAYROLL debit is a fee or a payback, not a paycheck).
  const mk = strong => (p, c, re, opts) => ({ id: T.ensure(p, c), re, strong, inOnly: !!(opts && opts.inOnly) });
  const S = mk(true), W = mk(false);
  // First match wins, so specific rules come before broad ones, and a confident rule sits before the weak rule that overlaps it.
  const RULES = [
    S('Income', 'Paycheck', /\b(PAYROLL|DIRECT DEP(OSIT)?|PAYCHECK|SALARY)\b/, { inOnly: true }),
    S('Investments', 'Dividend & Cap Gains', /DIVIDEND/, { inOnly: true }),
    S('Income', 'Income', /TAX REF(UND)?|IRS TREAS|SOCIAL SECURITY|SSA TREAS|UNEMPLOY\w*|INTEREST (PAID|EARNED)/, { inOnly: true }),
    S('Bills & Utilities', 'Television', /NETFLIX|HULU|DISNEY ?(\+|PLUS)|HBO|PARAMOUNT ?(\+|PLUS)|PEACOCK|YOUTUBE ?TV|PRIME VIDEO/),
    S('Entertainment', 'Music', /SPOTIFY|APPLE MUSIC|SIRIUSXM|AUDIBLE/),
    S('Entertainment', 'Entertainment', /ITUNES|XBOX|PLAYSTATION|NINTENDO|PATREON|TICKETMASTER|STUBHUB|\bAMC\b|REGAL/),
    W('Entertainment', 'Entertainment', /APPLE\.COM\/BILL|STEAM|CINEMA|THEATER|THEATRE|CONCERT|MUSEUM|\bGOLF\b|DISNEY|PARAMOUNT|PANDORA/),
    S('Shopping', 'Electronics & Software', /BEST BUY|APPLE STORE|ADOBE|DROPBOX|ICLOUD|OPENAI|ANTHROPIC|CHATGPT|GITHUB|MICROSOFT|GAMESTOP/),
    S('Food & Dining', 'Groceries', /KROGER|PUBLIX|\bALDI\b|SAFEWAY|WHOLE ?FOODS|TRADER JOE|\bH-?E-?B\b|SPROUTS|FOOD LION|WEGMANS|PIGGLY|GROCER|SUPERMARKET/),
    W('Food & Dining', 'Groceries', /COSTCO|SAMS CLUB|GIANT|MEIJER/),   // warehouse clubs and big-box stores also sell gas and general goods
    S('Food & Dining', 'Coffee Shops', /STARBUCKS|DUNKIN/),
    W('Food & Dining', 'Coffee Shops', /COFFEE|\bCAFE\b|\bTEA\b/),
    S('Food & Dining', 'Fast Food', /MCDONALD|CHICK-?FIL|WENDY'?S|BURGER KING|TACO BELL|SUBWAY|CHIPOTLE|DOMINO|\bKFC\b|POPEYES|SONIC DRIVE|PANERA|DAIRY QUEEN/),
    W('Food & Dining', 'Fast Food', /PIZZA|DOORDASH|UBER ?EATS|GRUBHUB|WAFFLE/),
    S('Food & Dining', 'Restaurants', /RESTAURANT|\bBBQ\b|SUSHI|IHOP|DENNY|OUTBACK|APPLEBEE|CHILI'?S|STEAKHOUSE/),
    W('Food & Dining', 'Restaurants', /DINER|GRILL|TAVERN|KITCHEN/),
    S('Food & Dining', 'Alcohol & Bars', /BREWING|LIQUOR/),
    W('Food & Dining', 'Alcohol & Bars', /\bPUB\b|WINE|\bBAR\b/),
    S('Auto & Transport', 'Gas', /\b(SHELL|EXXON|CHEVRON|BP|MOBIL|SUNOCO|MARATHON|VALERO|CITGO|CASEY'?S|QUIKTRIP|RACETRAC|WAWA|SPEEDWAY|PILOT|LOVE'?S|KWIK|CIRCLE K)\b|FUEL|GAS STATION/),
    S('Auto & Transport', 'Parking', /PARKING/),
    S('Auto & Transport', 'Auto Insurance', /GEICO|PROGRESSIVE|AUTO INS/),
    W('Auto & Transport', 'Auto Insurance', /STATE FARM|ALLSTATE|\bUSAA\b|LIBERTY MUTUAL|FARMERS INS/),   // these also sell home, renters and life cover
    S('Auto & Transport', 'Service & Parts', /AUTOZONE|O'?REILLY|ADVANCE AUTO|JIFFY LUBE|NAPA AUTO|\bTIRE|CAR WASH/),
    S('Travel', 'Rental Car & Taxi', /\b(UBER|LYFT|TAXI|HERTZ|AVIS)\b|ENTERPRISE RENT/),
    S('Travel', 'Air Travel', /AIRLINE|UNITED AIR|AMERICAN AIR|JETBLUE/),
    W('Travel', 'Air Travel', /\bDELTA\b|SOUTHWEST/),   // Delta Dental, Southwest Gas...
    S('Travel', 'Travel', /HOTEL|MARRIOTT|HILTON|AIRBNB|VRBO|EXPEDIA|BOOKING\.COM/),
    S('Bills & Utilities', 'Utilities', /ELECTRIC|SEWER|UTILIT|INTERNET|COMCAST|XFINITY|SPECTRUM|\bAT&T\b|\bATT\b|VERIZON|T-?MOBILE/),
    W('Bills & Utilities', 'Utilities', /\bPOWER\b|ENERGY|\bWATER\b|\bCABLE\b|WASTE|TRASH|\bPHONE\b/),
    S('Home', 'Mortgage & Rent', /\b(RENT|MORTGAGE|HOA)\b|APARTMENTS?/),
    W('Home', 'Mortgage & Rent', /\bLEASE\b/),   // could be a car lease
    S('Home', 'Home Improvement', /HOME DEPOT|LOWE'?S|FURNITURE|IKEA|PLUMB|HVAC/),
    S('Health & Fitness', 'Health Insurance', /HEALTH INS|BLUE CROSS|AETNA|CIGNA|UNITED ?HEALTH/),
    S('Health & Fitness', 'Pharmacy', /PHARMACY|\bCVS\b|WALGREENS|RITE AID/),
    S('Health & Fitness', 'Doctor', /DOCTOR|DENTAL|DENTIST|MEDICAL|HOSPITAL|CLINIC|URGENT CARE|OPTOM|LABCORP|QUEST DIAG/),
    S('Health & Fitness', 'Health & Fitness', /FITNESS|\bGYM\b|PLANET FIT/),
    S('Pets', 'Pet Food & Supplies', /PETCO|PETSMART|CHEWY/),
    S('Fees & Charges', 'ATM Fee', /ATM FEE/),
    S('Fees & Charges', 'Fees & Charges', /\b(FEE|OVERDRAFT|NSF|SERVICE CHARGE|INTEREST CHARGE|FINANCE CHARGE|LATE CHARGE)\b/),
    W('Fees & Charges', 'Fees & Charges', /\bMAINTENANCE\b/),   // could be home maintenance
    S('Uncategorized', 'Cash', /\b(ATM|CASH WITHDRAW\w*|CASH ADVANCE)\b/),
    S('Shopping', 'Shopping', /AMAZON|AMZN|\bTARGET\b|WALMART|WAL-?MART|EBAY|ETSY|OLD NAVY|KOHL|MACY|TJ ?MAXX|MARSHALLS|DOLLAR (TREE|GENERAL)|SHEIN|WAYFAIR/),
    W('Shopping', 'Shopping', /\bROSS\b|\bSTORE\b|\bSHOP\b/),
  ];

  const normalize = d => String(d || '').toUpperCase().replace(/[^A-Z0-9&'.\/#*\- +]+/g, ' ').replace(/\s+/g, ' ').trim();
  const NOISE = new Set(['POINT', 'OF', 'SALE', 'WITHDRAWAL', 'DEPOSIT', 'CARD', 'HOLD', 'POS', 'DEBIT', 'CREDIT', 'PURCHASE', 'ACH', 'CHECKCARD', 'VISA', 'MC',
    'RECURRING', 'PAYMENT', 'PMT', 'ONLINE', 'RELEASE', 'DATE', 'TST', 'SP', 'SQ', 'THE']);
  // A short, stable name for a merchant: the first three meaningful words; store numbers, dates and bank noise are dropped.
  const tokens = d => String(d || '').toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').split(/\s+/).filter(t => t.length > 1 && !/\d/.test(t) && !NOISE.has(t));
  const merchantKey = d => tokens(d).slice(0, 3).join(' ');

  // -> { id, strong } for the first matching rule, or { id: T.NONE, strong: false }. delta = signed amount (positive = money in).
  function match(desc, delta) {
    const d = normalize(desc);
    for (const r of RULES) { if (r.inOnly && delta < 0) continue; if (r.re.test(d)) return { id: r.id, strong: r.strong }; }
    return { id: T.NONE, strong: false };
  }
  const keyword = (desc, delta) => match(desc, delta).id;

  RS.cats = { normalize, tokens, merchantKey, keyword, match };
})(window.RS = window.RS || {});
