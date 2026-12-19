'use strict';

/* Mob-X-Ultra — petites banques de textes (jeux de mots, défis, complimens…).
   Contenu local : ces commandes répondent même sans connexion Internet. */

const BLAGUES = [
  'Pourquoi le livre de maths est-il triste ? Parce qu\'il a trop de problèmes.',
  'Que dit un mur à un autre mur ? Rendez-vous au coin.',
  'Pourquoi les poissons n\'aiment pas le piano ? Parce qu\'ils ont peur des écailles.',
  'Comment appelle-t-on un chat qui a perdu la tête ? Un chat-teau.',
  'Pourquoi l\'ordinateur a-t-il toussé ? Parce qu\'il avait un virus.',
  'Quel est le comble pour un électricien ? Ne pas être au courant.',
  'Que fait une fraise sur un cheval ? Tagada, tagada.',
  'Pourquoi le soleil ne va-t-il jamais à l\'école ? Parce qu\'il est déjà assez brillant.',
  'Qu\'est-ce qu\'un canard qui fait du vélo ? Un canard à roulettes.',
  'Pourquoi les girafes ont-elles un long cou ? Parce que leurs pieds sentent mauvais.',
  'Que dit un zéro à un huit ? Belle ceinture !',
  'Pourquoi la mer est-elle salée ? Parce que les poissons nagent dedans depuis trop longtemps.',
];

const COMPLIMENT = [
  'Tu as une énergie qui rend la journée plus légère. ✨',
  'Ton sourire vaut plus que mille mots.',
  'Tu es plus fort(e) que tu ne le crois.',
  'Ton humour est vraiment unique.',
  'Tu inspires les gens autour de toi sans même t\'en rendre compte.',
  'Tu as bon goût : le bleu te va à merveille.',
  'Ta gentillesse fait une vraie différence.',
  'Tu es la personne que tout le monde aime avoir dans son groupe.',
  'Ton intelligence et ta créativité forment un beau duo.',
  'Tu as un cœur en or et ça se voit.',
];

const PRAISE = [
  'Bravo, tu gères ! 👏',
  'Excellent travail, continue comme ça.',
  'C\'est très bien pensé, chapeau.',
  'Tu as assuré sur ce coup-là.',
  'Franchement, c\'est impressionnant.',
  'Belle réussite, tu peux être fier(ère) de toi.',
  'Tu progresses à une vitesse folle.',
  'Voilà le genre de chose qui mérite un grand bravo.',
];

const FLIRT = [
  'On se connaît à peine et pourtant tu occupes déjà mes pensées.',
  'Ton sourire mérite un panneau « agrandir la route ». 😍',
  'Si tu étais un bug, je ne voudrais jamais qu\'on me le corrige.',
  'Tu as un truc qui me fait oublier ce que j\'allais dire.',
  'Dis-moi, c\'est exprès que tu sois aussi charmant(e) ?',
  'Je crois que mon cœur a fait une mise à jour rien qu\'en te lisant.',
];

const PICKUPLINES = [
  'Tu as un GPS ? Non, pourquoi ? Je me suis perdu dans ton sourire.',
  'Crois-tu au coup de foudre ou je dois passer te chercher ?',
  'Tu es electricien(ne) ? Parce que tu allumes mon cœur.',
  'Si je t\'envoyais un sticker, tu me répondrais avec ton cœur ?',
  'Ton prénom, c\'est pas une liste de courses ? Il est trop beau pour être vrai.',
  'À part être magnifique, tu fais quoi dans la vie ?',
];

const LOVEQUOTES = [
  'Aimer, c\'est trouver sa richesse hors de soi. — Alcide d\'Orbigny',
  'Le cœur a ses raisons que la raison ne connaît point. — Blaise Pascal',
  'L\'amour est une fumée faite de la vapeur des soupirs. — Shakespeare',
  'Aimer, ce n\'est pas se regarder l\'un l\'autre, c\'est regarder ensemble dans la même direction. — Saint-Exupéry',
  'La plus belle chose à porter, c\'est le sourire de celui qu\'on aime.',
  'Un amour vrai ne se dit pas, il se prouve chaque jour.',
];

const DARES = [
  'Envoie un vocal de 10 secondes en chantant ta chanson préférée.',
  'Écris le prénom de ta dernière crise de rire sans expliquer pourquoi.',
  'Échange ton profil avec une photo improbable pendant 1 heure.',
  'Fais un compliment sincère à la dernière personne qui t\'a écrit.',
  'Envoie un emoji sans contexte et attends la réponse.',
  'Raconte ta pire blague, même si elle est nulle.',
  'Imite la voix d\'un personnage de dessin animé dans un vocal.',
];

const TRUTHS = [
  'Quelle est la chose la plus embarrassante qui te soit arrivée en public ?',
  'Quel est ton plus grand secret que presque personne ne connaît ?',
  'Quelle a été ta dernière excuse bidon ?',
  'Qui est la personne que tu apprécies le plus dans ce groupe ?',
  'Qu\'est-ce que tu ferais avec 1 million de FCFA demain ?',
  'Quelle est ta plus grande peur ?',
  'Quel est le mensonge le plus stupide que tu aies raconté ?',
  'Quelle habitude aimerais-tu arrêter ?',
];

const FUNFACTS = [
  'Les pieuvres ont trois cœurs et un cerveau réparti dans leurs tentacules.',
  'Le miel ne se périme pratiquement jamais : on en a retrouvé d\'encore comestible dans des tombes égyptiennes.',
  'La langue des baleines bleues peut peser autant qu\'un éléphant.',
  'Une journée sur Vénus dure plus longtemps qu\'une année sur Vénus.',
  'Les bananes sont légèrement radioactives à cause du potassium.',
  'Les fourmis n\'ont pas de poumons : elles respirent par des petits trous appelés spiracles.',
  'Il y a plus d\'étoiles dans l\'univers que de grains de sable sur toutes les plages de la Terre.',
  'Le cerveau humain produit environ 20 watts d\'électricité, assez pour une petite ampoule.',
  'Les chats passent environ 70 % de leur vie à dormir.',
  'L\'eau chaude gèle parfois plus vite que l\'eau froide : c\'est l\'effet Mpemba.',
];

const SCIENCEFACTS = [
  'La Terre tourne à environ 1 670 km/h à l\'équateur.',
  'La lumière du Soleil met environ 8 minutes et 20 secondes pour nous atteindre.',
  'Un atome est essentiellement composé de vide : si on y regardait de très près, on verrait surtout du rien.',
  'Le son ne se propage pas dans le vide : dans l\'espace, personne ne vous entend crier.',
  'Le corps humain contient environ 60 % d\'eau.',
  'Les éclairs peuvent atteindre 30 000 °C, cinq fois plus chaud que la surface du Soleil.',
  'La Lune s\'éloigne de la Terre d\'environ 3,8 cm par an.',
];

const TRIVIA = [
  ['Quel est le plus grand océan du monde ?', 'Pacifique'],
  ['Combien de côtés a un hexagone ?', '6'],
  ['Quel est le seul mammifère capable de voler ?', 'La chauve-souris'],
  ['En quelle année l\'homme a-t-il marché sur la Lune pour la première fois ?', '1969'],
  ['Quel est le symbole chimique de l\'or ?', 'Au'],
  ['Quelle est la planète la plus proche du Soleil ?', 'Mercure'],
  ['Qui a écrit « Le Petit Prince » ?', 'Antoine de Saint-Exupéry'],
  ['Combien de joueurs compte une équipe de football sur le terrain ?', '11'],
  ['Quelle est la langue la plus parlée au monde ?', 'L\'anglais (maternelle + seconde langue)'],
  ['Quel est le plus long fleuve d\'Afrique ?', 'Le Nil'],
];

const ADVICE = [
  'Commence par la plus petite étape : elle vaut mieux qu\'un grand plan jamais lancé.',
  'Dis ce que tu ressens avant que le silence ne décide à ta place.',
  'Prends 10 minutes de pause : la plupart des problèmes paraissent plus petits après une marche.',
  'Écris tes trois priorités du jour. Une seule compte vraiment.',
  'Demande de l\'aide plus tôt : personne ne réussit tout seul.',
  'Apprends quelque chose de chaque erreur, puis passe à autre chose.',
  'Économise un petit montant chaque semaine, même minime : la régularité bat le montant.',
];

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

module.exports = { BLAGUES, COMPLIMENT, PRAISE, FLIRT, PICKUPLINES, LOVEQUOTES, DARES, TRUTHS, FUNFACTS, SCIENCEFACTS, TRIVIA, ADVICE, pick };
