// First-run content: exam patterns, a small original question bank, one free diagnostic and sample cutoffs.
import { createHash } from 'node:crypto';
import { q, one, tx } from './db.js';
import { hashPassword } from './auth.js';
import { fingerprint } from './importer.js';

const group = (name, minutes, ...subjects) => ({ name, minutes, subjects: subjects.map(([subject, count, marks]) => ({ subject, count, marks })) });
const EXAMS = [
  ['MHTCET-PCM', 'MHT CET (PCM)', [group('Physics and Chemistry', 90, ['Physics', 50, 1], ['Chemistry', 50, 1]), group('Mathematics', 90, ['Mathematics', 50, 2])], 0],
  ['MHTCET-PCB', 'MHT CET (PCB)', [group('Physics and Chemistry', 90, ['Physics', 50, 1], ['Chemistry', 50, 1]), group('Biology', 90, ['Biology', 100, 1])], 0],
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
  if (await one('SELECT 1 FROM exams')) return;
  await tx(async (t) => {
    const exam = {};
    for (const [code, name, sections, neg] of EXAMS) exam[code] = (await t('INSERT INTO exams(code,name,sections,negative) VALUES($1,$2,$3,$4) RETURNING id', [code, name, JSON.stringify(sections), neg]))[0].id;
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
