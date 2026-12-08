// A Pokémon's gender: "M", "F" or "" (genderless). Rolled at random when it is created or its species changes, and
// editable on the My Team page. The data has no gender ratios, so this keeps the well-known exceptions (all-male,
// all-female and genderless families) and treats everything else as an even split.

const set = (s) => new Set(s.split("|").map((x) => x.trim()).filter(Boolean));

const GENDERLESS = set(`Magnemite|Magneton|Magnezone|Voltorb|Electrode|Hisuian Voltorb|Hisuian Electrode|Staryu|Starmie|Porygon|Porygon2|Porygon-Z|Ditto|Unown|Bronzor|Bronzong|Baltoy|Claydol|Beldum|Metang|Metagross|Lunatone|Solrock|Shedinja|Rotom|Klink|Klang|Klinklang|Tynamo|Eelektrik|Eelektross|Cryogonal|Golett|Golurk|Carbink|Phione|Manaphy|Minior|Falinks|Dhelmise|Sinistea|Polteageist|Stonjourner|Cosmog|Cosmoem|Solgaleo|Lunala|Necrozma|Type: Null|Silvally|Poipole|Naganadel|Blacephalon|Stakataka|Guzzlord|Pheromosa|Xurkitree|Celesteela|Kartana|Buzzwole|Nihilego|Zeraora|Meltan|Melmetal|Zacian|Zamazenta|Eternatus|Calyrex|Regieleki|Regidrago|Glastrier|Spectrier|Zarude|Dialga|Palkia|Giratina|Arceus|Darkrai|Shaymin|Mew|Mewtwo|Articuno|Zapdos|Moltres|Raikou|Entei|Suicune|Lugia|Ho-Oh|Celebi|Regirock|Regice|Registeel|Kyogre|Groudon|Rayquaza|Jirachi|Deoxys|Uxie|Mesprit|Azelf|Heatran|Regigigas|Victini|Cobalion|Terrakion|Virizion|Reshiram|Zekrom|Kyurem|Keldeo|Meloetta|Genesect|Xerneas|Yveltal|Zygarde|Diancie|Hoopa|Volcanion|Tapu Koko|Tapu Lele|Tapu Bulu|Tapu Fini|Magearna|Marshadow|Terapagos|Miraidon|Koraidon|Wo-Chien|Chien-Pao|Ting-Lu|Chi-Yu|Ogerpon|Okidogi|Munkidori|Fezandipiti|Pecharunt|Walking Wake|Iron Leaves|Gouging Fire|Raging Bolt|Iron Boulder|Iron Crown|Iron Treads|Iron Bundle|Iron Hands|Iron Jugulis|Iron Moth|Iron Thorns|Iron Valiant|Great Tusk|Scream Tail|Brute Bonnet|Flutter Mane|Slither Wing|Sandy Shocks|Roaring Moon|Gimmighoul|Gholdengo|Tadbulb|Bellibolt`);
const MALE_ONLY = set(`Nidorino|Nidoking|Tauros|Paldean Tauros|Hitmonlee|Hitmonchan|Hitmontop|Tyrogue|Volbeat|Throh|Sawk|Braviary|Mothim|Gallade|Rufflet|Tornadus|Thundurus|Landorus|Latios|Impidimp|Morgrem|Grimmsnarl|Kubfu|Urshifu`);
const FEMALE_ONLY = set(`Nidoran♀|Nidorina|Nidoqueen|Chansey|Blissey|Happiny|Kangaskhan|Jynx|Smoochum|Miltank|Illumise|Wormadam|Vespiquen|Cresselia|Mandibuzz|Vullaby|Flabébé|Floette|Florges|Petilil|Lilligant|Hisuian Lilligant|Bounsweet|Steenee|Tsareena|Salazzle|Latias|Froslass|Hatenna|Hattrem|Hatterene|Milcery|Alcremie|Enamorus|Fezandipiti`);
// the families that are mostly one way (7 in 8)
const MOSTLY_MALE = set(`Bulbasaur|Ivysaur|Venusaur|Charmander|Charmeleon|Charizard|Squirtle|Wartortle|Blastoise|Eevee|Chikorita|Bayleef|Meganium|Cyndaquil|Quilava|Typhlosion|Totodile|Croconaw|Feraligatr|Treecko|Grovyle|Sceptile|Torchic|Combusken|Blaziken|Mudkip|Marshtomp|Swampert|Turtwig|Grotle|Torterra|Chimchar|Monferno|Infernape|Piplup|Prinplup|Empoleon|Snivy|Servine|Serperior|Tepig|Pignite|Emboar|Oshawott|Dewott|Samurott|Chespin|Quilladin|Chesnaught|Fennekin|Braixen|Delphox|Froakie|Frogadier|Greninja|Rowlet|Dartrix|Decidueye|Litten|Torracat|Incineroar|Popplio|Brionne|Primarina|Grookey|Thwackey|Rillaboom|Scorbunny|Raboot|Cinderace|Sobble|Drizzile|Inteleon|Sprigatito|Floragatto|Meowscarada|Fuecoco|Crocalor|Skeledirge|Quaxly|Quaxwell|Quaquaval|Larvitar|Pupitar|Tyranitar|Dratini|Dragonair|Dragonite|Machop|Machoke|Machamp|Gastly|Haunter|Gengar|Onix|Steelix|Rhyhorn|Rhydon|Rhyperior|Snorlax|Aron|Lairon|Aggron`);
const MOSTLY_FEMALE = set(`Clefairy|Clefable|Cleffa|Togepi|Togetic|Togekiss|Vulpix|Ninetales|Jigglypuff|Wigglytuff|Igglybuff|Skitty|Delcatty|Marill|Azumarill|Azurill|Ralts|Kirlia|Meowstic`);

export const GENDER_NAMES = { M: "Male", F: "Female", "": "Genderless" };
export const GENDER_SYMBOL = { M: "♂", F: "♀", "": "" };

/** Which genders this species can have. */
export function gendersFor(speciesName) {
  const n = String(speciesName || "");
  if (GENDERLESS.has(n)) return [""];
  if (MALE_ONLY.has(n)) return ["M"];
  if (FEMALE_ONLY.has(n)) return ["F"];
  return ["M", "F"];
}

/** A random gender for the species: even odds, 7 in 8 for the families above, none at all for the genderless. */
export function rollGender(speciesName, rng = Math.random) {
  const options = gendersFor(speciesName);
  if (options.length === 1) return options[0];
  const n = String(speciesName || "");
  const pMale = MOSTLY_MALE.has(n) ? 0.875 : MOSTLY_FEMALE.has(n) ? 0.25 : 0.5;
  return rng() < pMale ? "M" : "F";
}

/** Gives a Pokémon a gender if it has none recorded (a save from before genders). Returns true if it changed. */
export function ensureGender(mon) {
  if (!mon || !mon.name || mon.gender !== undefined) return false;
  mon.gender = rollGender(mon.name);
  return true;
}

/** True if the gender is one this species can have. */
export function validGender(speciesName, gender) {
  return gendersFor(speciesName).includes(gender || "");
}
