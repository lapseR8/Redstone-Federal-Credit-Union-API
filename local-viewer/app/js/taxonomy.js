// Category taxonomy: parent categories with their sub-categories (names only, no personal data).
// The structure follows the categories in your exported transactions file. New pairs can be added at runtime
// (e.g. when you import a CSV with categories not listed here); those are stored with the model.
(function (RS) {
  const PARENTS = [   // [parent, hue (null = neutral), sub-categories]
    ["Transfer", null, ["Transfer"]],
    ["Food & Dining", 65, ["Food & Dining", "Alcohol & Bars", "Coffee Shops", "Fast Food", "Groceries", "Restaurants"]],
    ["Shopping", 325, ["Shopping", "Books", "Clothing", "Electronics & Software", "Hobbies"]],
    ["Uncategorized", null, ["Uncategorized", "Cash", "Check"]],
    ["Auto & Transport", 215, ["Auto & Transport", "Auto Insurance", "Gas", "Parking", "Public Transportation", "Service & Parts"]],
    ["Income", 150, ["Income", "Paycheck"]],
    ["Fees & Charges", 30, ["Fees & Charges", "ATM Fee"]],
    ["Pets", 95, ["Pets", "Pet Food & Supplies", "Pet Insurance", "Veterinary"]],
    ["Investments", 175, ["Investments", "Dividend & Cap Gains"]],
    ["Entertainment", 295, ["Entertainment", "Amusement", "Movies & DVDs", "Music"]],
    ["Bills & Utilities", 240, ["Bills & Utilities", "Television", "Utilities"]],
    ["Health & Fitness", 8, ["Health & Fitness", "Doctor", "Health Insurance", "Pharmacy"]],
    ["Home", 110, ["Home", "Home Improvement", "Home Services", "Lawn & Garden", "Mortgage & Rent"]],
    ["Personal Care", 345, ["Personal Care", "Hair"]],
    ["Travel", 195, ["Travel", "Air Travel", "Rental Car & Taxi"]],
    ["Gifts & Donations", 270, ["Charity", "Gift"]],
    ["Education", 125, ["Education", "Student Loan"]],
    ["Financial", 225, ["Financial"]],
    ["Taxes", 50, ["Taxes"]],
    ["Business Services", 160, ["Shipping"]],
  ];
  const T = RS.tax = { parents: [], cats: [], byId: Object.create(null), parentByName: Object.create(null) };
  const BAD = /^(__proto__|constructor|prototype)$/;
  const idOf = (p, c) => p + '|' + c;
  function addParent(name, hue) {
    if (T.parentByName[name]) return T.parentByName[name];
    const h = hue === undefined ? (name.split('').reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 7)) : hue;
    const P = { id: name, name, hue: h, transfer: name === 'Transfer', cats: [] };
    T.parents.push(P); T.parentByName[name] = P; return P;
  }
  function add(p, c, hue) {
    if (BAD.test(p) || BAD.test(c)) return T.NONE;   // names come from imported files: never let them shadow built-ins
    const P = addParent(p, hue), id = idOf(p, c);
    if (!T.byId[id]) { const C = { id, name: c, parent: p, hue: P.hue, transfer: P.transfer }; T.byId[id] = C; T.cats.push(C); P.cats.push(C); }
    return id;
  }
  T.NONE = idOf('Uncategorized', 'Uncategorized');
  for (const [p, hue, cs] of PARENTS) for (const c of cs) add(p, c, hue);
  // 'none' = nothing decided yet. It is the Uncategorized parent's own category.
  T.ensure = (p, c) => add(p, c);                 // returns the category id, creating the pair if new
  T.of = id => T.byId[id] || T.byId[T.NONE];
  T.isNone = id => id === T.NONE;
})(window.RS = window.RS || {});
