// First-run content: exam patterns, a small original question bank, one free diagnostic and sample cutoffs.
import { createHash } from 'node:crypto';
import { q, one, tx } from './db.js';
import { hashPassword } from './auth.js';
import { fingerprint } from './importer.js';
import { build } from './exam.js';
import { generate, figures } from './bank/make.js';
import { written } from './bank/facts.js';

const group = (name, minutes, ...subjects) => ({ name, minutes, subjects: subjects.map(([subject, count, marks]) => ({ subject, count, marks })) });
const full = (minutes, ...subjects) => [{ name: 'Full paper', minutes, subjects: subjects.map(([subject, count, marks, extra]) => ({ subject, count, marks, ...extra })) }];
// Patterns checked 23 Dec 2026 from published summaries. The admin panel asks for each one to be confirmed in the official bulletin.
// [code, name, category, sections, negative marking as a share of the marks, based on]
const EXAMS = [
  ['MHTCET-PCM', 'MHT CET (PCM)', 'State CET', [group('Physics and Chemistry', 90, ['Physics', 50, 1], ['Chemistry', 50, 1]), group('Mathematics', 90, ['Mathematics', 50, 2])], 0, '2026 brochure'],
  ['MHTCET-PCB', 'MHT CET (PCB)', 'State CET', [group('Physics and Chemistry', 90, ['Physics', 50, 1], ['Chemistry', 50, 1]), group('Biology', 90, ['Biology', 100, 1])], 0, '2026 brochure'],
  ['NEET-UG', 'NEET UG', 'Medical', full(180, ['Physics', 45, 4], ['Chemistry', 45, 4], ['Biology', 90, 4]), 0.25, '2026 pattern'],
  ['JEE-MAIN', 'JEE Main (Paper 1)', 'Engineering', full(180, ['Mathematics', 25, 4, { numeric: 5 }], ['Physics', 25, 4, { numeric: 5 }], ['Chemistry', 25, 4, { numeric: 5 }]), 0.25, '2027 bulletin'],
  ['CUET-UG', 'CUET UG (one subject)', 'University', full(60, ['Physics', 50, 5]), 0.2, '2026 pattern'],
  ['MAH-MBA', 'MAH-MBA CET', 'Postgraduate', full(120, ['Logical Reasoning', 60, 1], ['Quantitative Aptitude', 45, 1], ['Verbal Ability', 45, 1]), 0, '2027 pattern: 150 questions in 2 hours. The split between sections is a placeholder'],
  ['MAH-MCA', 'MAH-MCA CET', 'Postgraduate', full(90, ['Mathematics', 30, 2], ['Logical Reasoning', 30, 2], ['English', 10, 2], ['Computer Concepts', 30, 2]), 0, '2027 syllabus: 100 questions in 90 minutes. Confirm the split between sections'],
];
// [class, chapter, difficulty, question, [options], correct index, explanation]
const BANK = {
  Physics: [
    [11, 'Motion in a Plane', 'easy', 'A ball is thrown horizontally at 20 m/s from a height of 20 m. How far from the base does it land? (Take $g = 10\\ m/s^2$.)', ['20 m', '40 m', '60 m', '80 m'], 1, 'Time to fall: $t = \\sqrt{2h/g} = \\sqrt{4} = 2$ s. Range $= 20 \\times 2 = 40$ m.'],
    [11, 'Laws of Motion', 'medium', 'A 2 kg block on a rough floor ($\\mu = 0.2$) is pulled by a horizontal force of 10 N. Its acceleration is (take $g = 10\\ m/s^2$):', ['5 m/s²', '4 m/s²', '3 m/s²', '1 m/s²'], 2, 'Friction $= 0.2 \\times 2 \\times 10 = 4$ N. Net force 6 N, so $a = 6/2 = 3$ m/s².'],
    [11, 'Gravitation', 'medium', 'At what height above the surface does $g$ fall to one-fourth of its surface value? ($R$ is the radius of the Earth.)', ['$R/2$', '$R$', '$2R$', '$4R$'], 1, '$g_h = g\\,R^2/(R+h)^2 = g/4$ gives $R + h = 2R$, so $h = R$.'],
    [12, 'Oscillations', 'easy', 'The length of a simple pendulum is made four times as long. Its period becomes:', ['half', 'the same', 'double', 'four times'], 2, '$T = 2\\pi\\sqrt{L/g}$, so $T \\propto \\sqrt{L}$ and $\\sqrt{4} = 2$.'],
    [12, 'Electrostatics', 'medium', 'Two capacitors of 3 µF and 6 µF are joined in series across 9 V. The charge on each is:', ['9 µC', '18 µC', '27 µC', '81 µC'], 1, 'Series capacitance $= (3 \\times 6)/(3 + 6) = 2$ µF. $Q = CV = 2 \\times 9 = 18$ µC.'],
    [12, 'Current Electricity', 'medium', 'A cell of emf 2 V and internal resistance 0.5 Ω drives a 3.5 Ω resistor. The terminal voltage is:', ['1.50 V', '1.75 V', '2.00 V', '2.25 V'], 1, '$I = 2/(3.5 + 0.5) = 0.5$ A. $V = IR = 0.5 \\times 3.5 = 1.75$ V.'],
    [12, 'Current Electricity', 'easy', 'A wire of resistance 8 Ω is cut into two equal halves, which are joined in parallel. The resistance is now:', ['2 Ω', '4 Ω', '8 Ω', '16 Ω'], 0, 'Each half is 4 Ω. Two in parallel give 2 Ω.'],
    [12, 'Wave Optics', 'hard', 'In a double-slit experiment the slit separation is halved and the screen distance is doubled. The fringe width becomes:', ['one-fourth', 'the same', 'double', 'four times'], 3, '$\\beta = \\lambda D/d$. With $2D$ and $d/2$ the width is $4\\beta$.'],
    [12, 'Dual Nature of Radiation', 'hard', 'Light of photon energy 5 eV falls on a metal of work function 2 eV. The stopping potential is:', ['2 V', '3 V', '5 V', '7 V'], 1, '$K_{max} = 5 - 2 = 3$ eV, so the stopping potential is 3 V.'],
    [12, 'Atoms and Nuclei', 'medium', 'A sample has a half-life of 5 days. What fraction is left after 20 days?', ['1/4', '1/8', '1/16', '1/32'], 2, '20 days is 4 half-lives, so $(1/2)^4 = 1/16$ remains.'],
    [12, 'Kinetic Theory', 'medium', 'The rms speed of gas molecules at 27 °C is $v$. At what temperature is it $2v$?', ['54 °C', '327 °C', '600 °C', '927 °C'], 3, '$v \\propto \\sqrt{T}$, so $T = 4 \\times 300 = 1200$ K $= 927$ °C.'],
    [12, 'AC Circuits', 'easy', 'The peak value of an alternating voltage is 311 V. Its rms value is about:', ['110 V', '156 V', '220 V', '440 V'], 2, '$V_{rms} = 311/\\sqrt{2} \\approx 220$ V.'],
  ],
  Chemistry: [
    [11, 'Basic Concepts', 'easy', 'How many moles are present in 22 g of $CO_2$? (C = 12, O = 16)', ['0.25', '0.5', '1', '2'], 1, 'Molar mass is 44 g/mol, so $22/44 = 0.5$ mol.'],
    [11, 'Structure of Atom', 'medium', 'The maximum number of electrons that can have $n = 3$ and $l = 2$ is:', ['2', '6', '10', '14'], 2, 'This is the 3d subshell: 5 orbitals with 2 electrons each.'],
    [11, 'Chemical Bonding', 'medium', 'Which molecule has a zero dipole moment?', ['$NH_3$', '$H_2O$', '$BF_3$', '$CHCl_3$'], 2, '$BF_3$ is trigonal planar, so its three bond dipoles cancel.'],
    [12, 'Ionic Equilibria', 'easy', 'The pH of 0.001 M HCl at 25 °C is:', ['1', '2', '3', '11'], 2, '$[H^+] = 10^{-3}$ M, so pH = 3.'],
    [12, 'Solutions', 'medium', 'What is the molality of a solution of 10 g NaOH in 500 g water? (NaOH = 40)', ['0.25 m', '0.5 m', '1 m', '2 m'], 1, '$10/40 = 0.25$ mol in 0.5 kg gives 0.5 mol/kg.'],
    [12, 'Chemical Kinetics', 'medium', 'The rate constant of a first-order reaction is $0.0693\\ min^{-1}$. Its half-life is:', ['1 min', '6.93 min', '10 min', '69.3 min'], 2, '$t_{1/2} = 0.693/k = 0.693/0.0693 = 10$ min.'],
    [12, 'Chemical Kinetics', 'hard', 'Doubling the concentration of a reactant makes the rate eight times as large. The order in that reactant is:', ['1', '2', '3', '4'], 2, '$2^n = 8$, so $n = 3$.'],
    [12, 'Electrochemistry', 'medium', 'How many faradays are needed to deposit 1 mole of aluminium from molten $Al_2O_3$?', ['1 F', '2 F', '3 F', '6 F'], 2, '$Al^{3+} + 3e^- \\to Al$ needs 3 moles of electrons, which is 3 F.'],
    [12, 'Coordination Compounds', 'medium', 'The oxidation state of iron in $K_4[Fe(CN)_6]$ is:', ['+2', '+3', '+4', '+6'], 0, '$4(+1) + x + 6(-1) = 0$ gives $x = +2$.'],
    [12, 'Transition Elements', 'hard', 'The spin-only magnetic moment of $Mn^{2+}$ (Z = 25) is about:', ['1.73 BM', '3.87 BM', '4.90 BM', '5.92 BM'], 3, '$Mn^{2+}$ is $3d^5$ with 5 unpaired electrons: $\\sqrt{5 \\times 7} = 5.92$ BM.'],
    [12, 'Aldehydes and Ketones', 'easy', 'Which compound gives a silver mirror with Tollens’ reagent?', ['Propanone', 'Ethanal', 'Ethanol', 'Ethoxyethane'], 1, 'Tollens’ reagent oxidises aldehydes, and ethanal is the only aldehyde here.'],
    [12, 'Solid State', 'medium', 'How many atoms belong to one face-centred cubic unit cell?', ['1', '2', '4', '6'], 2, 'Corners: $8 \\times 1/8 = 1$. Faces: $6 \\times 1/2 = 3$. Total 4.'],
  ],
  Mathematics: [
    [11, 'Trigonometry', 'easy', 'The value of $\\sin 75^\\circ$ is:', ['$\\frac{\\sqrt3-1}{2\\sqrt2}$', '$\\frac{\\sqrt3+1}{2\\sqrt2}$', '$\\frac{\\sqrt3}{2}$', '$\\frac{\\sqrt3+1}{2}$'], 1, 'Use $\\sin(45^\\circ + 30^\\circ) = \\sin45^\\circ\\cos30^\\circ + \\cos45^\\circ\\sin30^\\circ$.'],
    [11, 'Permutations and Combinations', 'medium', 'In how many ways can a team of 3 be chosen from 8 students?', ['24', '56', '112', '336'], 1, '$^8C_3 = \\frac{8 \\cdot 7 \\cdot 6}{6} = 56$.'],
    [11, 'Probability', 'medium', 'Two fair dice are rolled. The probability that the sum is 9 is:', ['1/12', '1/9', '5/36', '1/6'], 1, 'Favourable pairs: (3,6), (4,5), (5,4), (6,3). $4/36 = 1/9$.'],
    [12, 'Matrices', 'easy', 'If $A = \\begin{pmatrix} 2 & 3 \\\\ 1 & 4 \\end{pmatrix}$, then $|A|$ is:', ['5', '8', '11', '-5'], 0, '$2 \\cdot 4 - 3 \\cdot 1 = 5$.'],
    [12, 'Differentiation', 'easy', 'If $y = x^2 e^x$, then $\\frac{dy}{dx}$ at $x = 1$ is:', ['$e$', '$2e$', '$3e$', '$4e$'], 2, '$y\' = e^x(x^2 + 2x)$, which is $3e$ at $x = 1$.'],
    [12, 'Differentiation', 'hard', 'If $x = \\cos t$ and $y = \\sin t$, then $\\frac{dy}{dx}$ at $t = \\pi/4$ is:', ['1', '-1', '0', '$\\sqrt2$'], 1, '$\\frac{dy}{dx} = \\frac{\\cos t}{-\\sin t} = -\\cot t = -1$.'],
    [12, 'Applications of Derivatives', 'medium', 'The maximum value of $f(x) = 6x - x^2$ is:', ['6', '9', '12', '18'], 1, '$f\'(x) = 6 - 2x = 0$ at $x = 3$, and $f(3) = 9$.'],
    [12, 'Definite Integration', 'medium', '$\\int_0^{\\pi/2} \\sin^2 x\\,dx$ equals:', ['$\\pi$', '$\\pi/2$', '$\\pi/4$', '1'], 2, 'The average of $\\sin^2 x$ on this interval is $1/2$, so the integral is $\\pi/4$.'],
    [12, 'Vectors', 'medium', 'If $\\vec a = 2\\hat i + 3\\hat j - \\hat k$ and $\\vec b = \\hat i + p\\hat j + 5\\hat k$ are perpendicular, then $p$ is:', ['-1', '1', '2', '3'], 1, '$2 + 3p - 5 = 0$ gives $p = 1$.'],
    [12, 'Line and Plane', 'hard', 'The distance of the point $(1, 2, 3)$ from the plane $2x + 2y + z = 0$ is:', ['1', '2', '3', '9'], 2, '$\\frac{|2 + 4 + 3|}{\\sqrt{4 + 4 + 1}} = 9/3 = 3$.'],
    [12, 'Differential Equations', 'medium', 'The solution of $\\frac{dy}{dx} = 2y$ with $y(0) = 3$ is:', ['$y = 3e^{2x}$', '$y = 2e^{3x}$', '$y = 3 + e^{2x}$', '$y = e^{2x} + 2x$'], 0, 'Separating gives $y = Ce^{2x}$, and $y(0) = 3$ gives $C = 3$.'],
    [12, 'Binomial Distribution', 'hard', 'For a binomial distribution with mean 4 and variance 3, $n$ is:', ['8', '12', '16', '20'], 2, '$q = 3/4$, so $p = 1/4$ and $n = 4 \\div \\frac14 = 16$.'],
  ],
  Biology: [
    [11, 'Cell Structure', 'easy', 'Which organelle carries out most of a cell’s aerobic respiration?', ['Ribosome', 'Mitochondrion', 'Golgi complex', 'Lysosome'], 1, 'The Krebs cycle and oxidative phosphorylation take place in mitochondria.'],
    [11, 'Photosynthesis', 'medium', 'In photosynthesis, the oxygen given out comes from:', ['carbon dioxide', 'glucose', 'water', 'chlorophyll'], 2, 'Photolysis of water in the light reaction releases oxygen.'],
    [11, 'Biomolecules', 'easy', 'The monomers of proteins are:', ['nucleotides', 'fatty acids', 'monosaccharides', 'amino acids'], 3, 'Amino acids join through peptide bonds to form proteins.'],
    [12, 'Inheritance', 'medium', 'A cross between two heterozygous tall pea plants (Tt × Tt) gives tall and dwarf plants in the ratio:', ['1 : 1', '3 : 1', '1 : 2 : 1', '9 : 7'], 1, 'TT and Tt are tall and tt is dwarf, which gives 3 : 1.'],
    [12, 'Inheritance', 'hard', 'The phenotypic ratio in the F2 generation of a Mendelian dihybrid cross is:', ['9 : 3 : 3 : 1', '3 : 1', '1 : 1 : 1 : 1', '15 : 1'], 0, 'Two independently assorting genes with dominance give 9 : 3 : 3 : 1.'],
    [12, 'Molecular Basis of Inheritance', 'easy', 'In DNA, adenine pairs with:', ['guanine', 'cytosine', 'thymine', 'uracil'], 2, 'A pairs with T through two hydrogen bonds.'],
    [12, 'Molecular Basis of Inheritance', 'medium', 'If a double-stranded DNA has 20% adenine, its cytosine content is:', ['20%', '30%', '40%', '60%'], 1, 'A = T = 20%, so G + C = 60% and C = 30%.'],
    [12, 'Human Physiology', 'medium', 'In a healthy heart, the normal pacemaker is the:', ['AV node', 'SA node', 'bundle of His', 'Purkinje fibres'], 1, 'The sinoatrial node starts each heartbeat.'],
    [12, 'Human Physiology', 'easy', 'Which blood cells carry oxygen?', ['Platelets', 'Lymphocytes', 'Erythrocytes', 'Neutrophils'], 2, 'Erythrocytes contain haemoglobin, which binds oxygen.'],
    [12, 'Plant Water Relations', 'medium', 'The water potential of pure water at standard conditions is:', ['zero', 'one', 'negative', 'infinite'], 0, 'It is taken as zero, and adding solutes makes it negative.'],
    [12, 'Biotechnology', 'hard', 'Which enzyme joins DNA fragments when recombinant DNA is made?', ['Helicase', 'Restriction endonuclease', 'DNA ligase', 'Exonuclease'], 2, 'DNA ligase seals the sugar-phosphate backbone.'],
    [12, 'Ecosystems', 'medium', 'If producers in a food chain hold 10,000 J, the energy expected at the secondary consumer level under the 10% law is:', ['1,000 J', '100 J', '10 J', '1 J'], 1, 'Primary consumers get 1,000 J and secondary consumers get 100 J.'],
  ],
};

const MORE = {
  'Logical Reasoning': [
    [null, 'Number Series', 'easy', 'Find the next number: 3, 7, 15, 31, ?', ['47', '55', '63', '65'], 2, 'Each term is double the one before, plus 1: $31 \\times 2 + 1 = 63$.'],
    [null, 'Coding and Decoding', 'easy', 'If CAT is written as DBU, how is DOG written?', ['EPH', 'CNF', 'EPG', 'FQI'], 0, 'Each letter moves one place forward: D to E, O to P, G to H.'],
    [null, 'Blood Relations', 'medium', 'Ravi says, “She is the daughter of my grandfather’s only son.” How is she related to Ravi?', ['Aunt', 'Sister', 'Cousin', 'Mother'], 1, 'His grandfather’s only son is Ravi’s father, so she is his sister.'],
    [null, 'Directions', 'medium', 'Meera walks 6 km north, then 8 km east. How far is she from the start?', ['7 km', '10 km', '12 km', '14 km'], 1, '$\\sqrt{6^2 + 8^2} = 10$ km.'],
    [null, 'Syllogisms', 'medium', 'All roses are flowers. Some flowers are red. Which conclusion must be true?', ['Some roses are red', 'All flowers are roses', 'Some flowers are roses', 'No rose is red'], 2, 'All roses are flowers, so some flowers are roses. Nothing links roses with red.'],
    [null, 'Arrangements', 'hard', 'In how many ways can 5 people sit around a round table?', ['20', '24', '60', '120'], 1, 'Around a circle: $(5 - 1)! = 24$.'],
    [null, 'Clocks and Calendars', 'hard', 'What is the angle between the hands of a clock at 3:30?', ['60°', '75°', '90°', '105°'], 1, 'Hour hand at $3.5 \\times 30 = 105°$, minute hand at $180°$. The difference is $75°$.'],
    [null, 'Ranking', 'easy', 'Asha is 12th from the front and 18th from the back of a queue. How many people are in it?', ['28', '29', '30', '31'], 1, '$12 + 18 - 1 = 29$.'],
  ],
  'Quantitative Aptitude': [
    [null, 'Percentages', 'easy', 'A price rises by 25% and then falls by 20%. The final change is:', ['5% rise', '5% fall', 'no change', '1% rise'], 2, '$1.25 \\times 0.80 = 1$.'],
    [null, 'Profit and Loss', 'easy', 'An item bought for ₹400 is sold for ₹460. The profit is:', ['12%', '13%', '15%', '16%'], 2, '$60/400 = 15\\%$.'],
    [null, 'Time and Work', 'medium', 'A finishes a job in 12 days and B in 6 days. Working together they need:', ['3 days', '4 days', '5 days', '9 days'], 1, '$1/12 + 1/6 = 1/4$ of the job each day.'],
    [null, 'Speed and Distance', 'medium', 'A 150 m train passes a pole in 9 seconds. Its speed is:', ['54 km/h', '60 km/h', '66 km/h', '72 km/h'], 1, '$150/9 = 16.67$ m/s, which is 60 km/h.'],
    [null, 'Simple Interest', 'easy', 'Simple interest on ₹5,000 at 8% a year for 3 years is:', ['₹1,000', '₹1,200', '₹1,250', '₹1,500'], 1, '$5000 \\times 0.08 \\times 3 = 1200$.'],
    [null, 'Averages', 'medium', 'The average of 5 numbers is 20. When one is removed the average is 18. The number removed is:', ['22', '24', '26', '28'], 3, '$5 \\times 20 - 4 \\times 18 = 28$.'],
    [null, 'Ratio and Proportion', 'medium', 'If $a : b = 2 : 3$ and $b : c = 4 : 5$, then $a : c$ is:', ['8 : 15', '2 : 5', '6 : 15', '8 : 12'], 0, '$\\frac{2}{3} \\times \\frac{4}{5} = \\frac{8}{15}$.'],
    [null, 'Compound Interest', 'hard', '₹8,000 at 5% a year, compounded yearly, earns in 2 years:', ['₹800', '₹810', '₹820', '₹840'], 2, '$8000 \\times (1.05^2 - 1) = 820$.'],
  ],
  'Verbal Ability': [
    [null, 'Synonyms', 'easy', 'Choose the word closest in meaning to “abundant”.', ['Scarce', 'Plentiful', 'Costly', 'Distant'], 1, 'Abundant means available in large amounts.'],
    [null, 'Antonyms', 'easy', 'Choose the word opposite in meaning to “transparent”.', ['Opaque', 'Clear', 'Thin', 'Bright'], 0, 'Light passes through something transparent, but not through something opaque.'],
    [null, 'Grammar', 'medium', 'Choose the correct sentence.', ['Neither of the answers are right.', 'Neither of the answers is right.', 'Neither of the answer is right.', 'Neither of the answers were right.'], 1, '“Neither” takes a singular verb, and “of the” takes a plural noun.'],
    [null, 'Fill in the Blanks', 'easy', 'She has been working here ____ 2019.', ['for', 'from', 'since', 'by'], 2, 'Use “since” with a starting point in time.'],
    [null, 'Idioms', 'medium', '“To burn the midnight oil” means:', ['to waste fuel', 'to work or study late into the night', 'to cook at night', 'to cause a fire'], 1, 'The phrase comes from working by an oil lamp.'],
    [null, 'Spelling', 'medium', 'Choose the correct spelling.', ['Accomodate', 'Acommodate', 'Accommodate', 'Acomodate'], 2, 'Double c and double m.'],
    [null, 'Grammar', 'medium', 'Change to passive: “The clerk typed the letter.”', ['The letter is typed by the clerk.', 'The letter was typed by the clerk.', 'The letter has been typed by the clerk.', 'The letter was being typed by the clerk.'], 1, 'Simple past becomes “was” with the past participle.'],
    [null, 'Vocabulary', 'hard', 'A person who can use both hands equally well is:', ['ambiguous', 'ambidextrous', 'ambivalent', 'amphibious'], 1, 'Ambidextrous describes equal skill with both hands.'],
  ],
  'Computer Concepts': [
    [null, 'Number Systems', 'easy', 'The binary number 1011 in decimal is:', ['9', '10', '11', '13'], 2, '$8 + 0 + 2 + 1 = 11$.'],
    [null, 'Data Structures', 'easy', 'Which data structure works on last in, first out?', ['Queue', 'Stack', 'Tree', 'Graph'], 1, 'The last item pushed on a stack is the first to be popped.'],
    [null, 'Algorithms', 'medium', 'The worst-case number of comparisons in binary search of $n$ sorted items grows as:', ['$n$', '$\\log n$', '$n \\log n$', '$n^2$'], 1, 'Each step halves the part left to search.'],
    [null, 'Databases', 'medium', 'Which key uniquely identifies each row of a table?', ['Foreign key', 'Primary key', 'Candidate row', 'Index file'], 1, 'A primary key is unique and never empty.'],
    [null, 'Networks', 'medium', 'Which protocol turns a website name into an IP address?', ['HTTP', 'FTP', 'DNS', 'SMTP'], 2, 'The Domain Name System looks up the address for a name.'],
    [null, 'Operating Systems', 'medium', 'Two processes each wait for something the other holds. This is called:', ['paging', 'deadlock', 'swapping', 'caching'], 1, 'Neither process can go on, so both are stuck.'],
    [null, 'Boolean Algebra', 'hard', 'The expression $A + \\overline{A}B$ simplifies to:', ['$A$', '$B$', '$AB$', '$A + B$'], 3, '$A + \\overline{A}B = (A + \\overline{A})(A + B) = A + B$.'],
    [null, 'Computer Basics', 'easy', 'Which memory loses its contents when the power is off?', ['ROM', 'RAM', 'SSD', 'DVD'], 1, 'RAM is volatile.'],
  ],
  English: [
    [null, 'Grammar', 'easy', 'Choose the correct article: “He is ____ honest man.”', ['a', 'an', 'the', 'no article'], 1, 'The h in “honest” is silent, so the word starts with a vowel sound.'],
    [null, 'Vocabulary', 'easy', 'The plural of “criterion” is:', ['criterions', 'criterias', 'criteria', 'criterion'], 2, 'The word comes from Greek and keeps the plural “criteria”.'],
    [null, 'Prepositions', 'medium', 'She is good ____ mathematics.', ['in', 'at', 'on', 'with'], 1, 'The usual phrase is “good at”.'],
    [null, 'Tenses', 'medium', 'By the time we arrived, the film ____.', ['started', 'has started', 'had started', 'starts'], 2, 'Use the past perfect for the earlier of two past events.'],
  ],
};
// Numerical and multiple-answer questions, used by JEE-style papers: [subject, class, chapter, difficulty, question, options, key, explanation]
const TYPED = [
  ['Physics', 11, 'Kinematics', 'easy', 'A car starts from rest and accelerates at 3 m/s² for 6 s. How far does it travel, in metres?', [], { v: 54, tol: 0 }, '$s = \\frac12 a t^2 = \\frac12 \\times 3 \\times 36 = 54$ m.'],
  ['Physics', 12, 'Current Electricity', 'medium', 'Resistors of 6 Ω and 12 Ω are joined in parallel across 12 V. What total current flows, in amperes?', [], { v: 3, tol: 0 }, 'The combined resistance is 4 Ω, so $I = 12/4 = 3$ A.'],
  ['Chemistry', 11, 'Basic Concepts', 'easy', 'How many grams of NaOH are in 500 mL of a 0.2 M solution? (NaOH = 40)', [], { v: 4, tol: 0 }, '$0.2 \\times 0.5 \\times 40 = 4$ g.'],
  ['Chemistry', 12, 'Electrochemistry', 'medium', 'The oxidation number of chromium in $K_2Cr_2O_7$ is +$x$. Find $x$.', [], { v: 6, tol: 0 }, '$2(+1) + 2x + 7(-2) = 0$ gives $x = 6$.'],
  ['Mathematics', 11, 'Sequences', 'easy', 'Find the sum of the first 20 natural numbers.', [], { v: 210, tol: 0 }, '$\\frac{20 \\times 21}{2} = 210$.'],
  ['Mathematics', 12, 'Definite Integration', 'medium', 'Evaluate $\\int_0^3 x^2\\,dx$.', [], { v: 9, tol: 0 }, '$\\left[x^3/3\\right]_0^3 = 9$.'],
  ['Physics', 11, 'Units and Dimensions', 'medium', 'Which of these are vector quantities?', ['Momentum', 'Energy', 'Torque', 'Temperature'], [0, 2], 'Momentum and torque have direction. Energy and temperature do not.'],
  ['Chemistry', 11, 'Chemical Bonding', 'medium', 'Which of these molecules are linear?', ['$CO_2$', '$H_2O$', '$BeCl_2$', '$NH_3$'], [0, 2], '$CO_2$ and $BeCl_2$ have two bond regions and no lone pair on the centre atom.'],
  ['Mathematics', 11, 'Quadratic Equations', 'medium', 'Which values are roots of $x^2 - 5x + 6 = 0$?', ['1', '2', '3', '6'], [1, 2], '$(x - 2)(x - 3) = 0$.'],
];

const SAMPLE_CAP = [['Sahyadri Sample College', 'Pune', 97.2], ['Bhima Sample Institute', 'Pune', 91.5], ['Godavari Sample College', 'Nashik', 84], ['Panchganga Sample Institute', 'Kolhapur', 72]]
  .flatMap(([c, city, base]) => [['Computer Engineering', 0], ['AI and Data Science', -2.5], ['Electronics', -8], ['Mechanical Engineering', -19]]
    .flatMap(([b, d]) => [['OPEN', 0], ['OBC', -2.8], ['EWS', -1.6], ['SC', -11], ['ST', -22]].map(([k, e]) => [c, b, city, k, Math.round((base + d + e) * 10) / 10])));

export async function seed() {
  const email = (process.env.ADMIN_EMAIL || 'admin@purvank.local').toLowerCase();
  if (!(await one(`SELECT 1 FROM users WHERE role='admin'`))) {
    if (!process.env.ADMIN_PASSWORD) throw new Error('Set ADMIN_PASSWORD before the first start.');
    await q(`INSERT INTO users(role,name,email,pass,must_change) VALUES('admin','Administrator',$1,$2,$3)`, [email, await hashPassword(process.env.ADMIN_PASSWORD), process.env.NODE_ENV === 'production']);
  }
  // Locked out? Set ADMIN_RESET to any new word: the ADMIN_EMAIL account goes back to ADMIN_PASSWORD, once per word.
  const word = process.env.ADMIN_RESET?.trim();
  if (word && process.env.ADMIN_PASSWORD) {
    const mark = createHash('sha256').update(word).digest('hex').slice(0, 16);
    if (!(await one(`SELECT 1 FROM audit WHERE action='Admin password reset from server settings' AND detail=$1`, [mark]))) {
      const pass = await hashPassword(process.env.ADMIN_PASSWORD);
      await tx(async (t) => {
        const [u] = await t(`UPDATE users SET pass=$2,must_change=true,totp_on=false,totp_secret=NULL,active=true WHERE email=$1 AND role='admin' RETURNING id`, [email, pass]);
        if (!u) { console.log('ADMIN_RESET: no admin account uses ADMIN_EMAIL'); return; }
        await t('DELETE FROM sessions WHERE user_id=$1', [u.id]); await t(`INSERT INTO audit(user_id,action,detail) VALUES($1,'Admin password reset from server settings',$2)`, [u.id, mark]);
        console.log('ADMIN_RESET: admin password was reset');
      });
    }
  }
  if (!(await one('SELECT 1 FROM exams'))) await first();
  if (!(await one(`SELECT 1 FROM settings WHERE key='all_exams_added'`))) await expand();
  if (!(await one(`SELECT 1 FROM settings WHERE key='full_bank_1'`))) await fill();
}

async function first() {
  await tx(async (t) => {
    const exam = {};
    for (const [code, name, , sections, neg] of EXAMS.slice(0, 2)) exam[code] = (await t('INSERT INTO exams(code,name,sections,negative) VALUES($1,$2,$3,$4) RETURNING id', [code, name, JSON.stringify(sections), neg]))[0].id;
    const ids = {};
    for (const [subject, list] of Object.entries(BANK)) {
      ids[subject] = [];
      for (const [cls, ch, diff, body, options, ans, exp] of list) {
        ids[subject].push((await t(`INSERT INTO questions(subject,class_level,chapter,difficulty,body,options,answer,explanation,status,source,fingerprint) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'approved','Purvank starter set',$9) RETURNING id`,
          [subject, cls, ch, diff, body, JSON.stringify(options), ans, exp, fingerprint(body, options)]))[0].id);
      }
    }
    for (const [code, third, marks] of [['MHTCET-PCM', 'Mathematics', 2], ['MHTCET-PCB', 'Biology', 1]]) {
      const sections = [group('Diagnostic', 24, ['Physics', 8, 1], ['Chemistry', 8, 1], [third, 8, marks])];
      const [p] = await t(`INSERT INTO papers(exam_id,title,kind,sections,max_attempts,solutions,status) VALUES($1,$2,'diagnostic',$3,3,'instant','live') RETURNING id`, [exam[code], `Free diagnostic: ${code.endsWith('PCM') ? 'PCM' : 'PCB'}`, JSON.stringify(sections)]);
      let pos = 0; for (const s of sections[0].subjects) for (const id of ids[s.subject].slice(0, 8)) await t('INSERT INTO paper_questions VALUES($1,$2,0,$3,$4)', [p.id, id, pos++, s.marks]);
    }
    for (const r of SAMPLE_CAP) await t('INSERT INTO cap_options(college,branch,city,category,cutoff,sample) VALUES($1,$2,$3,$4,$5,true)', r);
  });
}

/** Adds every exam, the wider starter set and their diagnostics. Runs once, on new and existing databases, and never changes what is there. */
async function expand() {
  await tx(async (t) => {
    const add = async (subject, cls, ch, diff, body, options, type, answer, key, exp) => { await t(`INSERT INTO questions(subject,class_level,chapter,difficulty,body,options,qtype,answer,key,explanation,status,source,fingerprint) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'approved','Purvank starter set',$11) ON CONFLICT(fingerprint) DO NOTHING`, [subject, cls, ch, diff, body, JSON.stringify(options), type, answer, key === null ? null : JSON.stringify(key), exp, fingerprint(body, options)]); };
    for (const [subject, list] of Object.entries(MORE)) for (const [cls, ch, diff, body, options, ans, exp] of list) await add(subject, cls, ch, diff, body, options, 'single', ans, null, exp);
    for (const [subject, cls, ch, diff, body, options, key, exp] of TYPED) await add(subject, cls, ch, diff, body, options, Array.isArray(key) ? 'multiple' : 'numeric', null, key, exp);
    for (const [code, name, category, sections, neg, based] of EXAMS) await t(`INSERT INTO exams(code,name,category,sections,negative,based_on) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(code) DO UPDATE SET category=EXCLUDED.category,based_on=COALESCE(exams.based_on,EXCLUDED.based_on)`, [code, name, category, JSON.stringify(sections), neg, based]);
    const D = { 'NEET-UG': [['Physics', 8, 4], ['Chemistry', 8, 4], ['Biology', 8, 4]], 'JEE-MAIN': [['Mathematics', 8, 4, { numeric: 2 }], ['Physics', 8, 4, { numeric: 2 }], ['Chemistry', 8, 4, { numeric: 2 }]], 'CUET-UG': [['Physics', 10, 5]], 'MAH-MBA': [['Logical Reasoning', 8, 1], ['Quantitative Aptitude', 8, 1], ['Verbal Ability', 8, 1]], 'MAH-MCA': [['Mathematics', 6, 2], ['Logical Reasoning', 6, 2], ['English', 4, 2], ['Computer Concepts', 8, 2]] };
    const T = { 'NEET-UG': 24, 'JEE-MAIN': 45, 'CUET-UG': 12, 'MAH-MBA': 20, 'MAH-MCA': 22 };
    for (const [code, subs] of Object.entries(D)) {
      const [e] = await t('SELECT id,name,negative FROM exams WHERE code=$1', [code]); if ((await t(`SELECT 1 FROM papers WHERE exam_id=$1 AND kind='diagnostic'`, [e.id])).length) continue;
      const sections = full(T[code], ...subs); sections[0].name = 'Diagnostic'; const { rows, short } = await build(t, sections, e.id); if (short.length) continue;
      const [p] = await t(`INSERT INTO papers(exam_id,title,kind,sections,negative,max_attempts,solutions,status) VALUES($1,$2,'diagnostic',$3,$4,3,'instant','live') RETURNING id`, [e.id, `Free diagnostic: ${e.name.replace(/ \(.*/, '')}`, JSON.stringify(sections), e.negative]);
      for (const [i, r] of rows.entries()) await t('INSERT INTO paper_questions VALUES($1,$2,$3,$4,$5)', [p.id, r[0], r[1], i, r[2]]);
    }
    await t(`INSERT INTO settings(key,value) VALUES('all_exams_added','true')`);
  });
}

// Patterns checked 1 Jan 2027. MBA: revised 2027 pattern, and the 2026 one that older papers follow. MCA: 2026 pattern. BBA and BCA share one CET: 2026 brochure.
const UG = () => full(120, ['English', 30, 1], ['Logical Reasoning', 30, 1], ['General Knowledge', 20, 1], ['Computer Concepts', 20, 1]);
const NEWER = [
  ['MAH-MBA', 'MAH-MBA CET', 'Postgraduate', full(120, ['Logical Reasoning', 60, 1], ['Abstract Reasoning', 10, 1], ['Quantitative Aptitude', 40, 1], ['Verbal Ability', 40, 1]), '2027 pattern: 150 questions in 120 minutes'],
  ['MAH-MBA-OLD', 'MAH-MBA CET (old pattern, 200 questions)', 'Postgraduate', full(150, ['Logical Reasoning', 75, 1], ['Abstract Reasoning', 25, 1], ['Quantitative Aptitude', 50, 1], ['Verbal Ability', 50, 1]), '2026 pattern: 200 questions in 150 minutes. Use it for older papers'],
  ['MAH-MCA', 'MAH-MCA CET', 'Postgraduate', full(90, ['Mathematics', 30, 2], ['Logical Reasoning', 30, 2], ['English', 20, 2], ['Computer Concepts', 20, 2]), '2026 pattern: 100 questions in 90 minutes'],
  ['MAH-BBA', 'BBA / BMS / BBM CET', 'Undergraduate', UG(), '2026 brochure: 100 questions in 120 minutes'],
  ['MAH-BCA', 'BCA CET', 'Undergraduate', UG(), '2026 brochure: 100 questions in 120 minutes. Same paper as BBA'],
];
/** Adds the large practice bank, the newer patterns and one full mock for every exam. Runs once. An exam pattern the admin has changed is left alone. */
async function fill() {
  await tx(async (t) => {
    const figs = figures(); const pics = new Map();
    for (const f of figs) pics.set(f.body, (await t(`INSERT INTO images(mime,data) VALUES('image/svg+xml',$1) RETURNING id`, [Buffer.from(f.svg)]))[0].id);
    const rows = [...generate(), ...written(), ...figs].map((x) => ({ s: x.subject, c: x.cls, h: x.chapter, d: x.difficulty, b: x.body, o: x.options, a: x.answer, t: x.qtype, k: x.key, e: x.explanation, i: pics.get(x.body) ?? null, f: fingerprint(x.body, x.options) }));
    for (let i = 0; i < rows.length; i += 200) await t(`INSERT INTO questions(subject,class_level,chapter,difficulty,body,options,answer,qtype,key,explanation,image_id,status,source,fingerprint)
      SELECT x->>'s',(x->>'c')::int,x->>'h',x->>'d',x->>'b',x->'o',(x->>'a')::int,x->>'t',NULLIF(x->'k','null'::jsonb),x->>'e',(x->>'i')::int,'approved','Purvank practice set',x->>'f' FROM jsonb_array_elements($1::jsonb) x ON CONFLICT(fingerprint) DO NOTHING`, [JSON.stringify(rows.slice(i, i + 200))]);
    const before = new Map(EXAMS.map((e) => [e[0], JSON.stringify(e[3])])); const plain = (s) => JSON.stringify(s.map((x) => ({ name: x.name, minutes: x.minutes, subjects: x.subjects.map((y) => ({ subject: y.subject, count: y.count, marks: y.marks, ...(y.numeric && { numeric: y.numeric }) })) })));
    for (const [code, name, category, sections, based] of NEWER) {
      const [e] = await t('SELECT id,sections FROM exams WHERE code=$1', [code]);
      if (!e) await t('INSERT INTO exams(code,name,category,sections,negative,based_on) VALUES($1,$2,$3,$4,0,$5)', [code, name, category, JSON.stringify(sections), based]); else if (plain(e.sections) === before.get(code)) await t('UPDATE exams SET sections=$2,based_on=$3 WHERE id=$1', [e.id, JSON.stringify(sections), based]);
    }
    for (const e of await t('SELECT * FROM exams WHERE active ORDER BY id')) {
      const short = e.name.replace(/ \((PCM|PCB)\)/, ' $1');
      if (!(await t(`SELECT 1 FROM papers WHERE exam_id=$1 AND kind='diagnostic'`, [e.id])).length) {
        const s = e.sections.map((x) => ({ name: 'Diagnostic', minutes: Math.max(12, Math.round(x.minutes / 5)), subjects: x.subjects.map((y) => ({ subject: y.subject, count: Math.max(4, Math.round(y.count / 5)), marks: y.marks })) })); const r = await build(t, s, e.id);
        if (!r.short.length) { const [p] = await t(`INSERT INTO papers(exam_id,title,kind,sections,negative,max_attempts,solutions,status) VALUES($1,$2,'diagnostic',$3,$4,3,'instant','live') RETURNING id`, [e.id, `Free diagnostic: ${short}`, JSON.stringify(s), e.negative]); for (const [i, x] of r.rows.entries()) await t('INSERT INTO paper_questions VALUES($1,$2,$3,$4,$5)', [p.id, x[0], x[1], i, x[2]]); }
      }
      if ((await build(t, e.sections, e.id)).short.length) continue; // not enough questions for a full paper yet
      await t(`INSERT INTO papers(exam_id,title,kind,sections,negative,max_attempts,solutions,status,random) VALUES($1,$2,'mock',$3,$4,10,'instant','live',true)`, [e.id, `Full mock: ${short}`, JSON.stringify(e.sections), e.negative]);
    }
    await t(`INSERT INTO settings(key,value) VALUES('full_bank_1','true')`);
  });
}
