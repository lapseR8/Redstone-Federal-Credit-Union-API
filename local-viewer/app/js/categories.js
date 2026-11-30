// Text helpers and a small keyword fallback. The trained model (model.js) is the main categorizer;
// these rules only catch things the model has never seen. Rules map onto the taxonomy in taxonomy.js.
(function (RS) {
  const T = RS.tax;
  const R = (p, c, re) => ({ id: T.ensure(p, c), re });
  // First match wins, so specific rules come before broad ones.
  const RULES = [
    R('Income', 'Paycheck', /\b(PAYROLL|DIRECT DEP(OSIT)?|PAYCHECK|SALARY)\b/),
    R('Investments', 'Dividend & Cap Gains', /DIVIDEND/),
    R('Income', 'Income', /TAX REF(UND)?|IRS TREAS|SOCIAL SECURITY|SSA TREAS|UNEMPLOY\w*|INTEREST (PAID|EARNED)/),
    R('Bills & Utilities', 'Television', /NETFLIX|HULU|DISNEY ?\+?|HBO|PARAMOUNT|PEACOCK|YOUTUBE ?TV|PRIME VIDEO/),
    R('Entertainment', 'Music', /SPOTIFY|APPLE MUSIC|SIRIUSXM|PANDORA|AUDIBLE/),
    R('Entertainment', 'Entertainment', /ITUNES|APPLE\.COM\/BILL|XBOX|PLAYSTATION|NINTENDO|STEAM|PATREON|CINEMA|THEATER|THEATRE|\bAMC\b|REGAL|TICKETMASTER|STUBHUB|CONCERT|MUSEUM|\bGOLF\b/),
    R('Shopping', 'Electronics & Software', /BEST BUY|APPLE STORE|ADOBE|DROPBOX|ICLOUD|OPENAI|ANTHROPIC|CHATGPT|GITHUB|MICROSOFT|GAMESTOP/),
    R('Food & Dining', 'Groceries', /KROGER|PUBLIX|\bALDI\b|SAFEWAY|WHOLE ?FOODS|TRADER JOE|\bH-?E-?B\b|COSTCO|SAMS CLUB|SPROUTS|FOOD LION|GIANT|WEGMANS|MEIJER|PIGGLY|GROCER|SUPERMARKET/),
    R('Food & Dining', 'Coffee Shops', /STARBUCKS|DUNKIN|COFFEE|\bCAFE\b|TEA\b/),
    R('Food & Dining', 'Fast Food', /MCDONALD|CHICK-?FIL|WENDY|BURGER KING|TACO BELL|SUBWAY|CHIPOTLE|PIZZA|DOMINO|DOORDASH|UBER ?EATS|GRUBHUB|\bKFC\b|POPEYES|SONIC DRIVE|WAFFLE|PANERA|DAIRY QUEEN/),
    R('Food & Dining', 'Restaurants', /RESTAURANT|DINER|GRILL|\bBBQ\b|SUSHI|IHOP|DENNY|OUTBACK|APPLEBEE|CHILI'?S|TAVERN|KITCHEN|STEAKHOUSE/),
    R('Food & Dining', 'Alcohol & Bars', /BREWING|\bPUB\b|LIQUOR|WINE|\bBAR\b/),
    R('Auto & Transport', 'Gas', /\b(SHELL|EXXON|CHEVRON|BP|MOBIL|SUNOCO|MARATHON|VALERO|CITGO|CASEY'?S|QUIKTRIP|RACETRAC|WAWA|SPEEDWAY|PILOT|LOVE'?S|KWIK|CIRCLE K)\b|FUEL|GAS STATION/),
    R('Auto & Transport', 'Parking', /PARKING/),
    R('Auto & Transport', 'Auto Insurance', /GEICO|STATE FARM|PROGRESSIVE|ALLSTATE|\bUSAA\b|LIBERTY MUTUAL|FARMERS INS|AUTO INS/),
    R('Auto & Transport', 'Service & Parts', /AUTOZONE|O'?REILLY|ADVANCE AUTO|JIFFY LUBE|NAPA|\bTIRE|CAR WASH/),
    R('Travel', 'Rental Car & Taxi', /\b(UBER|LYFT|TAXI|HERTZ|AVIS)\b|ENTERPRISE RENT/),
    R('Travel', 'Air Travel', /AIRLINE|\bDELTA\b|UNITED AIR|AMERICAN AIR|SOUTHWEST|JETBLUE/),
    R('Travel', 'Travel', /HOTEL|MARRIOTT|HILTON|AIRBNB|VRBO|EXPEDIA|BOOKING\.COM/),
    R('Bills & Utilities', 'Utilities', /ELECTRIC|\bPOWER\b|ENERGY|\bWATER\b|SEWER|UTILIT|INTERNET|COMCAST|XFINITY|SPECTRUM|\bAT&T\b|\bATT\b|VERIZON|T-?MOBILE|\bCABLE\b|WASTE|TRASH|\bPHONE\b/),
    R('Home', 'Mortgage & Rent', /\b(RENT|MORTGAGE|HOA|LEASE)\b|APARTMENTS?/),
    R('Home', 'Home Improvement', /HOME DEPOT|LOWE'?S|FURNITURE|IKEA|PLUMB|HVAC/),
    R('Health & Fitness', 'Health Insurance', /HEALTH INS|BLUE CROSS|AETNA|CIGNA|UNITED ?HEALTH/),
    R('Health & Fitness', 'Pharmacy', /PHARMACY|\bCVS\b|WALGREENS|RITE AID/),
    R('Health & Fitness', 'Doctor', /DOCTOR|DENTAL|DENTIST|MEDICAL|HOSPITAL|CLINIC|URGENT CARE|OPTOM|LABCORP|QUEST DIAG/),
    R('Health & Fitness', 'Health & Fitness', /FITNESS|\bGYM\b|PLANET FIT/),
    R('Pets', 'Pet Food & Supplies', /PETCO|PETSMART|CHEWY/),
    R('Fees & Charges', 'ATM Fee', /ATM FEE/),
    R('Fees & Charges', 'Fees & Charges', /\b(FEE|OVERDRAFT|NSF|SERVICE CHARGE|INTEREST CHARGE|FINANCE CHARGE|LATE CHARGE|MAINTENANCE)\b/),
    R('Uncategorized', 'Cash', /\b(ATM|CASH WITHDRAW\w*|CASH ADVANCE)\b/),
    R('Shopping', 'Shopping', /AMAZON|AMZN|\bTARGET\b|WALMART|WAL-?MART|EBAY|ETSY|OLD NAVY|KOHL|MACY|TJ ?MAXX|MARSHALLS|\bROSS\b|DOLLAR (TREE|GENERAL)|SHEIN|WAYFAIR|\bSTORE\b|\bSHOP\b/),
  ];

  const normalize = d => String(d || '').toUpperCase().replace(/[^A-Z0-9&'.\/#*\- +]+/g, ' ').replace(/\s+/g, ' ').trim();
  const NOISE = new Set(['POINT', 'OF', 'SALE', 'WITHDRAWAL', 'DEPOSIT', 'CARD', 'HOLD', 'POS', 'DEBIT', 'CREDIT', 'PURCHASE', 'ACH', 'CHECKCARD', 'VISA', 'MC',
    'RECURRING', 'PAYMENT', 'PMT', 'ONLINE', 'RELEASE', 'DATE', 'TST', 'SP', 'SQ', 'THE']);
  // A short, stable name for a merchant: the first three meaningful words; store numbers, dates and bank noise are dropped.
  const tokens = d => String(d || '').toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').split(/\s+/).filter(t => t.length > 1 && !/\d/.test(t) && !NOISE.has(t));
  const merchantKey = d => tokens(d).slice(0, 3).join(' ');

  function keyword(desc) {
    const d = normalize(desc);
    for (const r of RULES) if (r.re.test(d)) return r.id;
    return T.NONE;
  }

  RS.cats = { normalize, tokens, merchantKey, keyword };
})(window.RS = window.RS || {});
