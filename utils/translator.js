const translationMap = {
    // Categories / UI
    "طاولة": "Table",
    "تذكرة": "Ticket",
    "نادل": "Serveur",
    "المجموع": "Total",
    "سعر": "Prix",
    "الكمية": "Qte",
    "توصيل": "Delivery",
    "توصيل / Delivery": "Delivery",

    // Products (Common fast food items)
    "شوارما": "Shawarma",
    "شاورما": "Shawarma",
    "سندويتش": "Sandwich",
    "ساندويتش": "Sandwich",
    "دجاج": "Poulet",
    "لحم": "Viande",
    "مرقاز": "Merguez",
    "كبدة": "Foie",
    "إسكالوب": "Escalope",
    "هامبورغ": "Hamburger",
    "برغر": "Burger",
    "بيتزا": "Pizza",
    "تاكوس": "Tacos",
    "بانيني": "Panini",
    "سلطة": "Salade",
    "فريت": "Frites",
    "بطاطا": "Frites",
    "مشروبات": "Boissons",
    "مشروب": "Boisson",
    "ماء": "Eau",
    "عصير": "Jus",
    "غازية": "Gazeuse",

    // Sauces & Condiments
    "صلصة": "Sauce",
    "ثوم": "Ail",
    "حار": "Piquant",
    "هريسة": "Harissa",
    "مايونيز": "Mayonnaise",
    "كاتشب": "Ketchup",
    "موتارد": "Moutarde",
    "مايو": "Mayo",
    "صوص": "Sauce",
    "بيضاء": "Blanche",
    "حمراء": "Rouge",
    "الجزائرية": "Algerienne",
    "سمورا": "Samourai",

    // Common Supplements/Toppings
    "بدون": "Sans",
    "مع": "Avec",
    "اضافات": "Supplements",
    "اضافة": "Supplement",
    "جبن": "Fromage",
    "بيض": "Oeuf",
    "بيضة": "Oeuf",
    "خس": "Salade",
    "طماطم": "Tomate",
    "بصل": "Oignon",
    "خيار": "Concombre",
    "مخلل": "Cornichon",
    "زيتون": "Olive",
    "فلفل": "Poivron",
    "جزر": "Carotte",
    "كرنب": "Chou",
    "ذرة": "Mais",
    "خبز": "Pain",
    "مطلوع": "Matlouh",
    "بانيني": "Panini",
    "صحن": "Plat",
    "ميكس": "Mix",
    "بدون": "Sans",
    "نقص": "Moins",
    "زيادة": "Plus",
    "زايد": "Plus",
    "ملح": "Sel",
    "شوية": "Un peu",
    "بزاف": "Beaucoup",
    "فرماج": "Fromage",
    "طيب": "Bien cuit",
    "نص": "Demi",
    "خفيف": "Léger",
    "قوي": "Fort"
};

function translateText(text) {
    if (!text) return "";

    // 1. Check for exact match first
    if (translationMap[text]) {
        return translationMap[text];
    }

    // 2. Word-by-word replacement for phrases
    let translated = text;
    Object.keys(translationMap).forEach(arabic => {
        // Use a regex to replace all occurrences
        const regex = new RegExp(arabic, 'g');
        translated = translated.replace(regex, translationMap[arabic]);
    });

    // 3. Remove any remaining Arabic/non-ASCII characters (to avoid ??? symbols)
    // Keep only Latin letters, numbers, spaces, and common punctuation
    // translated = translated.replace(/[^\x00-\x7F]/g, '');

    // 4. Clean up extra spaces
    translated = translated.replace(/\s+/g, ' ').trim();

    return translated;
}

module.exports = { translateText };
