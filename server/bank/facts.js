// Original written questions. One per line: chapter | question | right answer | wrong | wrong | wrong | reason
const SYN = 'Diligent=Hardworking,Brief=Short,Courageous=Brave,Obstinate=Stubborn,Vacant=Empty,Conceal=Hide,Rapid=Fast,Timid=Shy,Commence=Begin,Assist=Help,Vast=Huge,Feeble=Weak,Candid=Frank,Prohibit=Forbid,Weary=Tired,Annual=Yearly,Sufficient=Enough,Fragile=Easily broken,Genuine=Real,Hostile=Unfriendly,Lucid=Clear,Novice=Beginner,Reluctant=Unwilling,Scarce=Rare,Tranquil=Calm,Unite=Join,Wealthy=Rich,Adversary=Opponent,Compel=Force,Frugal=Thrifty,Jovial=Cheerful,Keen=Eager,Lofty=High,Mend=Repair,Ponder=Think deeply,Seldom=Not often';
const ANT = 'Accept=Reject,Expand=Contract,Victory=Defeat,Ascend=Descend,Scarcity=Abundance,Humble=Proud,Artificial=Natural,Permanent=Temporary,Optimist=Pessimist,Guilty=Innocent,Shallow=Deep,Import=Export,Barren=Fertile,Rigid=Flexible,Ancient=Modern,Praise=Criticise,Maximum=Minimum,Arrival=Departure,Bitter=Sweet,Cruel=Kind,Reveal=Hide,Strict=Lenient,Voluntary=Compulsory,Profit=Loss,Simple=Complicated,Include=Omit';
const ONE = 'A person who cannot read or write=Illiterate;A person who eats no meat or fish=Vegetarian;The study of the stars and planets=Astronomy;A speech made without preparation=Impromptu;A person who knows many languages=Polyglot;Something that cannot be seen=Invisible;A book about a person’s own life, written by that person=Autobiography;Lasting only a very short time=Ephemeral;A place where birds are kept=Aviary;A doctor who treats children=Paediatrician;A government by the people=Democracy;A person who walks on foot=Pedestrian;Something that can catch fire easily=Inflammable;A person who loves books=Bibliophile;Happening once every two years=Biennial;A person who looks on the bright side=Optimist;An animal that lives on land and in water=Amphibian;That which cannot be avoided=Inevitable;A person who works for the good of others=Philanthropist;A group of ships=Fleet;The life story of a person, written by someone else=Biography;A person who travels to space=Astronaut;A word with the same meaning as another=Synonym;A list of items for discussion at a meeting=Agenda';
const IDIOM = 'To break the ice=To start a conversation in an awkward situation;Once in a blue moon=Very rarely;To let the cat out of the bag=To reveal a secret;A piece of cake=Something very easy;To hit the nail on the head=To say exactly the right thing;To beat around the bush=To avoid the main point;To cost an arm and a leg=To be very expensive;Under the weather=Slightly ill;To call it a day=To stop working for now;To turn a deaf ear=To refuse to listen;To bite the bullet=To face something unpleasant with courage;At the eleventh hour=At the last moment;To burn bridges=To make it impossible to go back;A blessing in disguise=Something good that first seemed bad;To add fuel to the fire=To make a bad situation worse;To be all ears=To listen eagerly;To get cold feet=To become too nervous to act;To kill two birds with one stone=To achieve two aims with one action;To sit on the fence=To avoid taking sides;Through thick and thin=In good times and bad';
const SPELL = 'Necessary,Neccessary,Necesary,Neccesary;Separate,Seperate,Separete,Sepparate;Embarrass,Embarass,Embarras,Emmbarass;Definitely,Definately,Definitly,Definetly;Occurrence,Occurence,Ocurrence,Occurrance;Privilege,Priviledge,Privelege,Previlege;Committee,Commitee,Comittee,Committe;Recommend,Recomend,Reccommend,Reccomend;Government,Goverment,Governmant,Govenment;Receive,Recieve,Receeve,Receve;Maintenance,Maintainance,Maintenence,Maintanance;Conscience,Concience,Consciense,Conscence;Beginning,Begining,Beggining,Beginnig;Questionnaire,Questionaire,Questionnare,Questionairre;Environment,Enviroment,Envirnoment,Envoirnment;Knowledge,Knowlege,Knowledje,Knoledge;Succeed,Succed,Suceed,Sucseed;Calendar,Calender,Calandar,Calander;Grammar,Grammer,Gramar,Grammor;Rhythm,Rythm,Rhythem,Rythem';
const ENG = `
Prepositions | He is afraid ____ dogs. | of | from | with | by | The usual phrase is “afraid of”.
Prepositions | The train arrives ____ 6 o’clock. | at | on | in | to | Use “at” with clock times.
Prepositions | She was born ____ 5 March. | on | in | at | by | Use “on” with dates.
Prepositions | They divided the cake ____ the two children. | between | among | along | into | “Between” is used for two.
Prepositions | He has been ill ____ three days. | for | since | from | by | Use “for” with a length of time.
Prepositions | The cat jumped ____ the wall and ran away. | over | among | of | between | It crossed from one side of the wall to the other.
Prepositions | We depend ____ rain for our crops. | on | of | at | with | The usual phrase is “depend on”.
Prepositions | This bag is different ____ mine. | from | of | at | by | The usual phrase is “different from”.
Prepositions | He congratulated me ____ my success. | on | for | at | about | The usual phrase is “congratulate on”.
Prepositions | The meeting will be held ____ Monday. | on | in | at | of | Use “on” with days.
Prepositions | She prefers tea ____ coffee. | to | than | over | from | “Prefer” is followed by “to”.
Prepositions | The bridge was built ____ 1998. | in | on | at | by | Use “in” with years.
Articles | Choose the correct article: “She is ____ university student.” | a | an | the | no article | “University” starts with a y sound.
Articles | Choose the correct article: “____ Ganga is a sacred river.” | The | A | An | No article | River names take “the”.
Articles | Choose the correct article: “He waited for ____ hour.” | an | a | the | no article | The h in “hour” is silent.
Grammar | Choose the correct sentence. | Each of the boys has a bat. | Each of the boys have a bat. | Each of the boy has a bat. | Each of the boys having a bat. | “Each” takes a singular verb.
Grammar | Which of these sentences is correct? | The news is good. | The news are good. | The news were good. | The news have been good. | “News” is singular.
Grammar | If I ____ you, I would accept the offer. | were | am | was being | be | An unreal condition uses “were”.
Grammar | The teacher, with her students, ____ going to the museum. | is | are | were | have | The verb agrees with “teacher”.
Grammar | He is taller than ____ other boy in the class. | any | all | every of | some | Use “any other” with a comparative.
Grammar | Change to indirect speech: He said, “I am tired.” | He said that he was tired. | He said that I am tired. | He said that he is being tired. | He told that he tired. | “Am” becomes “was”, and “I” becomes “he”.
Grammar | Change to passive: “They are building a school.” | A school is being built by them. | A school is built by them. | A school was being built by them. | A school has been built by them. | Present continuous becomes “is being” with the past participle.
Grammar | Choose the correct question tag: “You are coming, ____?” | aren’t you | are you | don’t you | isn’t it | A positive statement takes a negative tag.
Grammar | Choose the correct question tag: “She doesn’t sing, ____?” | does she | doesn’t she | is she | did she | A negative statement takes a positive tag.
Grammar | This is the ____ film I have ever seen. | best | better | good | more good | Use the superlative with “ever”.
Tenses | While I ____ dinner, the phone rang. | was cooking | am cooking | have cooked | cook | The past continuous shows what was going on.
Tenses | She ____ in Pune since 2020. | has lived | is living | lives | lived | “Since” goes with the present perfect.
Tenses | The sun ____ in the east. | rises | rose | is rising | has risen | Use the simple present for facts.
Tenses | By next June, he ____ his degree. | will have finished | finishes | has finished | is finishing | Use the future perfect for something done before a future time.
Tenses | I ____ my keys, so I cannot open the door now. | have lost | lose | am losing | had lose | The present perfect links a past action to now.
Plurals | The plural of “analysis” is: | analyses | analysises | analysis | analysa | Words ending in -is change to -es.
Plurals | The plural of “sheep” is: | sheep | sheeps | sheepes | shep | “Sheep” does not change.
Conjunctions | He worked hard, ____ he failed. | yet | because | so | therefore | “Yet” shows contrast.
Conjunctions | Take an umbrella ____ it rains. | in case | so | although | despite | “In case” means as a precaution.
Conjunctions | ____ it was raining, they went out. | Although | Because | Unless | Despite | “Although” joins two opposite ideas and is followed by a clause.
Sentence Order | Arrange: (P) to the market (Q) went (R) my mother (S) yesterday | RQPS | QRPS | PQRS | SPQR | My mother went to the market yesterday.
Sentence Order | Arrange: (P) the truth (Q) always (R) speak (S) you should | SQRP | PQRS | RSPQ | QPSR | You should always speak the truth.
Sentence Order | Arrange: (P) is (Q) honesty (R) the best (S) policy | QPRS | PQRS | RSQP | SRPQ | Honesty is the best policy.`;
const RC = [
  ['Every monsoon, the village of Nandur lost half its rain to the river. In 2012 the farmers dug small ponds at the edge of each field. The ponds cost little, but they held water until February. Within three years most families were growing a second crop, and fewer young people left to look for work in the city.', [
    ['What problem did the village have?', 'Rainwater flowed away unused', ['Too little rain fell', 'The river flooded the fields', 'The soil was poor'], 'Half the rain was lost to the river.'], ['What did the farmers build?', 'Small ponds', ['A large dam', 'Deep wells', 'A canal'], 'They dug small ponds at the edge of each field.'], ['Until when did the ponds hold water?', 'February', ['December', 'April', 'June'], 'The passage says so directly.'], ['Why did fewer young people leave?', 'Farming gave more work', ['The city had closed', 'Travel became costly', 'The school improved'], 'A second crop gave families work at home.'], ['The best title for the passage is:', 'Small ponds, big change', ['Life in the city', 'The history of rivers', 'How to sell crops'], 'The passage is about what the ponds changed.']]],
  ['Sleep is not wasted time. While we sleep, the brain sorts the day’s events and keeps what matters. Students who study late into the night often remember less than those who stop early and rest. A short walk and a fixed bedtime help more than a third cup of tea.', [
    ['According to the passage, what does the brain do during sleep?', 'Sorts and stores the day’s events', ['Stops working', 'Forgets everything', 'Creates new facts'], 'It sorts events and keeps what matters.'], ['Who often remembers less?', 'Students who study late into the night', ['Students who rest early', 'Students who walk', 'Students who drink no tea'], 'The third sentence says this.'], ['Which two habits does the writer suggest?', 'A short walk and a fixed bedtime', ['More tea and late study', 'Long naps and games', 'Early lunch and reading'], 'They are named in the last sentence.'], ['The writer’s view of sleep is that it is:', 'useful', ['a waste of time', 'only for children', 'harmful to study'], 'The passage opens by saying sleep is not wasted time.'], ['In the passage, “sorts” means:', 'arranges', ['repairs', 'hides', 'counts'], 'The brain puts the events in order.']]],
  ['When the first printing presses reached Europe, copyists feared for their jobs. Some did lose work. But cheaper books created new readers, and new readers needed teachers, editors and booksellers. The press did not end work with words. It moved that work to new places.', [
    ['Why were copyists afraid?', 'Machines might take their work', ['Books were banned', 'Paper was scarce', 'Readers were too many'], 'They feared for their jobs.'], ['What made more people read?', 'Cheaper books', ['New laws', 'Fewer schools', 'Longer holidays'], 'Cheaper books created new readers.'], ['Which job grew because of printing?', 'Editor', ['Copyist', 'Farmer', 'Sailor'], 'Teachers, editors and booksellers were needed.'], ['The main idea is that new technology:', 'changes the kind of work people do', ['always destroys work', 'never affects workers', 'should be stopped'], 'The last two sentences say that work moved to new places.'], ['The tone of the passage is:', 'balanced', ['angry', 'fearful', 'humorous'], 'It admits the loss and also shows the gain.']]],
];
const GK = `
Geography | Which is the longest river that flows through India? | Brahmaputra | Yamuna | Godavari | Tapi | Counting its whole course from Tibet, the Brahmaputra is longer than the other three.
Geography | Which is the largest state of India by area? | Rajasthan | Maharashtra | Madhya Pradesh | Uttar Pradesh | Rajasthan covers about 3.42 lakh sq km.
Geography | The Tropic of Cancer does not pass through: | Maharashtra | Gujarat | Rajasthan | Jharkhand | It crosses eight states, and Maharashtra is south of it.
Geography | The highest peak in Maharashtra is: | Kalsubai | Salher | Mahabaleshwar | Harishchandragad | Kalsubai is 1,646 m high.
Geography | Which is the largest ocean? | Pacific | Atlantic | Indian | Arctic | It covers about a third of the Earth’s surface.
Geography | The capital of Australia is: | Canberra | Sydney | Melbourne | Perth | Sydney is the largest city, but Canberra is the capital.
Geography | Which planet is the largest in the solar system? | Jupiter | Saturn | Earth | Neptune | Jupiter is heavier than all the other planets together.
Geography | The Sahara desert is in: | Africa | Asia | Australia | South America | It covers much of North Africa.
Geography | Ajanta and Ellora caves are in which state? | Maharashtra | Madhya Pradesh | Karnataka | Odisha | Both are in the Chhatrapati Sambhajinagar area.
History | Who founded Swarajya and was crowned at Raigad in 1674? | Chhatrapati Shivaji Maharaj | Bajirao I | Shahu Maharaj | Sambhaji Maharaj | His coronation took place at Raigad fort.
History | In which year did India become a republic? | 1950 | 1947 | 1949 | 1952 | The Constitution came into force on 26 January 1950.
History | Who chaired the drafting committee of the Indian Constitution? | Dr B. R. Ambedkar | Dr Rajendra Prasad | Jawaharlal Nehru | Sardar Patel | Dr Rajendra Prasad chaired the whole Constituent Assembly.
History | The Dandi March of 1930 was against the tax on: | salt | cotton | land | tea | Gandhiji broke the salt law at Dandi.
History | Who wrote “Jana Gana Mana”? | Rabindranath Tagore | Bankim Chandra Chatterjee | Sarojini Naidu | Muhammad Iqbal | It became the national anthem in 1950.
History | “Swaraj is my birthright” was said by: | Lokmanya Tilak | Mahatma Gandhi | Bhagat Singh | Gopal Krishna Gokhale | Bal Gangadhar Tilak made it a national call.
History | Who started the first school for girls in Pune with Jyotirao Phule in 1848? | Savitribai Phule | Pandita Ramabai | Ramabai Ranade | Tarabai Shinde | She is remembered as one of India’s first woman teachers.
Polity | The lower house of the Indian Parliament is the: | Lok Sabha | Rajya Sabha | Vidhan Sabha | Vidhan Parishad | The Rajya Sabha is the upper house.
Polity | The minimum voting age in India is: | 18 | 16 | 21 | 25 | It was lowered from 21 to 18 in 1989.
Polity | How many Fundamental Duties are listed in the Indian Constitution? | 11 | 6 | 10 | 12 | Ten came in 1976 and the eleventh in 2002.
Polity | The term of the Lok Sabha is normally: | 5 years | 4 years | 6 years | 3 years | It can be dissolved earlier.
Economy | The central bank of India is the: | Reserve Bank of India | State Bank of India | NABARD | SEBI | It issues currency and regulates banks.
Economy | GST stands for: | Goods and Services Tax | General Sales Tax | Government Service Tax | Goods and Sales Tariff | It came into force on 1 July 2017.
Economy | Which body regulates the Indian stock market? | SEBI | RBI | IRDAI | NITI Aayog | SEBI is the Securities and Exchange Board of India.
Economy | The Bombay Stock Exchange index of 30 companies is called: | SENSEX | NIFTY | NASDAQ | FTSE | NIFTY 50 belongs to the National Stock Exchange.
Economy | A rise in the general level of prices is called: | inflation | deflation | recession | devaluation | It lowers what money can buy.
Economy | UPI, used for instant payments, stands for: | Unified Payments Interface | United Payment India | Universal Pay Identity | Unified Pay Instrument | It is run by the National Payments Corporation of India.
Science | Which gas do plants take in to make food? | Carbon dioxide | Oxygen | Nitrogen | Hydrogen | It is used in photosynthesis.
Science | The unit of electric current is the: | ampere | volt | ohm | watt | The volt measures potential difference.
Science | Which vitamin does the body make in sunlight? | Vitamin D | Vitamin A | Vitamin C | Vitamin K | The skin makes it under sunlight.
Science | Who proposed the laws of motion? | Isaac Newton | Albert Einstein | Galileo Galilei | James Watt | He published them in 1687.
Science | The chemical formula of common salt is: | NaCl | KCl | NaOH | CaCO₃ | It is sodium chloride.
Science | ISRO’s Chandrayaan-3 landed in August 2023 on: | the Moon | Mars | Venus | an asteroid | It landed near the lunar south pole.
Science | The instrument that measures earthquakes is the: | seismograph | barometer | hygrometer | thermometer | A barometer measures air pressure.
Sports | How many players does a cricket team have on the field? | 11 | 10 | 9 | 12 | Each side plays eleven.
Sports | The Olympic Games are normally held every: | 4 years | 2 years | 3 years | 5 years | Each season’s Games come every four years.
Sports | The term “checkmate” is used in: | chess | carrom | badminton | bridge | It ends the game when the king cannot escape.
Sports | Neeraj Chopra won Olympic gold at Tokyo in: | javelin throw | shot put | discus throw | long jump | He won it in August 2021.
Culture | Lavani is a folk dance of: | Maharashtra | Punjab | Gujarat | Kerala | It is performed to the beat of the dholki.
Culture | Bihu is a festival of: | Assam | Kerala | Punjab | Goa | It marks the Assamese new year and harvests.
Culture | The headquarters of the United Nations is in: | New York | Geneva | Paris | London | Geneva has a large UN office, but not the headquarters.
Culture | World Environment Day is on: | 5 June | 22 April | 21 June | 16 September | 22 April is Earth Day.
Culture | International Yoga Day is on: | 21 June | 5 June | 7 April | 1 May | It was first observed in 2015.`;
const COMP = `
Computer Basics | Which part of a computer carries out instructions? | CPU | Monitor | Hard disk | Keyboard | The central processing unit runs programs.
Computer Basics | One byte is equal to: | 8 bits | 4 bits | 16 bits | 10 bits | Eight bits make a byte.
Computer Basics | One kilobyte, counted in binary, is: | 1,024 bytes | 1,000 bits | 512 bytes | 1,024 bits | $2^{10} = 1024$.
Computer Basics | Which of these is an input device? | Scanner | Printer | Speaker | Projector | A scanner sends data into the computer.
Computer Basics | Which of these is an output device? | Printer | Mouse | Microphone | Joystick | A printer gives out results on paper.
Computer Basics | Which memory is the fastest? | Cache | RAM | Hard disk | Pen drive | Cache sits closest to the processor.
Computer Basics | The instructions that start a computer are stored in: | ROM | RAM | Cache | Register | ROM keeps them when the power is off.
Computer Basics | ALU stands for: | Arithmetic Logic Unit | Array Logic Unit | Application Logic Unit | Arithmetic Load Unit | It does calculations and comparisons.
Software | Which of these is an operating system? | Linux | Oracle | Python | Chrome | The others are a database, a language and a browser.
Software | A program that turns the whole source code into machine code before running is a: | compiler | interpreter | loader | editor | An interpreter works one line at a time.
Software | Which of these is application software? | Spreadsheet program | Operating system | Device driver | Boot loader | The others are system software.
Software | The keyboard shortcut for “undo” in Windows is: | Ctrl + Z | Ctrl + Y | Ctrl + U | Ctrl + X | Ctrl + Y usually does “redo”.
Software | In a spreadsheet, which symbol starts a formula? | = | # | & | $ | For example, =A1+B1.
Software | The file extension .xlsx belongs to: | a spreadsheet | a picture | a video | a web page | It is the Microsoft Excel format.
Networks | The full form of LAN is: | Local Area Network | Large Area Network | Linked Access Network | Local Access Node | It covers a small place such as an office.
Networks | Which device joins two different networks? | Router | Monitor | Scanner | UPS | It forwards data between networks.
Networks | HTTP is used to: | transfer web pages | send email only | print files | compress data | It is the Hypertext Transfer Protocol.
Networks | An IPv4 address has: | 32 bits | 64 bits | 128 bits | 16 bits | IPv6 has 128 bits.
Networks | Which protocol sends email from one server to another? | SMTP | DNS | DHCP | FTP | SMTP is the Simple Mail Transfer Protocol.
Networks | How many layers does the OSI model have? | 7 | 4 | 5 | 6 | They run from physical to application.
Security | A program that copies itself and harms files is a: | virus | browser | compiler | driver | Antivirus software looks for it.
Security | An email that tricks you into giving your password is: | phishing | caching | formatting | hosting | It pretends to come from someone you trust.
Security | Changing data into a secret code is called: | encryption | compilation | defragmentation | indexing | Only someone with the key can read it.
Programming | In C, which symbol ends a statement? | ; | : | . | , | Every statement ends with a semicolon.
Programming | In C, the first index of an array is: | 0 | 1 | −1 | any number | Arrays count from 0.
Programming | What does `+"`%`"+` give in C when used on two integers? | The remainder | The quotient | A percentage | The product | For example, 7 % 3 is 1.
Programming | A function that calls itself is called: | recursive | iterative | static | inline | It needs a condition to stop.
Programming | Which loop in C always runs at least once? | do-while | while | for | none of these | It tests the condition at the end.
Programming | In C, the operator for “equal to” is: | == | = | != | := | A single = assigns a value.
Data Structures | Which data structure works on first in, first out? | Queue | Stack | Tree | Heap | The first item to enter leaves first.
Data Structures | In a linked list, each node holds data and: | a link to the next node | its index number | the list size | a loop counter | The link leads to the next node.
Data Structures | The number of nodes in a full binary tree with 3 levels is: | 7 | 6 | 8 | 3 | $1 + 2 + 4 = 7$.
Databases | SQL is used to: | work with databases | design web pages | draw pictures | edit sound | It is the Structured Query Language.
Databases | Which SQL command reads rows from a table? | SELECT | INSERT | UPDATE | DROP | SELECT returns the rows that match.
Databases | A column in one table that refers to the primary key of another is a: | foreign key | candidate key | super key | index key | It links the two tables.
Operating Systems | Using part of the disk as if it were main memory is called: | virtual memory | cache memory | flash memory | read-only memory | It lets large programs run.
Boolean Algebra | The output of an AND gate is 1 when: | all inputs are 1 | any input is 1 | all inputs are 0 | inputs differ | One 0 makes the output 0.
Boolean Algebra | Which gate gives 1 only when its two inputs differ? | XOR | AND | OR | NAND | 0 and 1 give 1, while equal inputs give 0.
Boolean Algebra | $A + A$ in Boolean algebra equals: | $A$ | $2A$ | 1 | 0 | OR of a value with itself is the same value.`;
const CHEM = `
11 | Structure of Atom | The number of orbitals in the shell $n = 3$ is: | 9 | 3 | 6 | 18 | There are $n^2 = 9$ orbitals.
11 | Structure of Atom | Which quantum number gives the shape of an orbital? | Azimuthal | Principal | Magnetic | Spin | $l$ decides the shape.
11 | Structure of Atom | No two electrons in an atom can have the same four quantum numbers. This is: | Pauli’s exclusion principle | Hund’s rule | the Aufbau principle | Heisenberg’s principle | Two electrons in an orbital differ in spin.
11 | Periodic Table | Which element has the highest electronegativity? | Fluorine | Oxygen | Chlorine | Nitrogen | It is 4.0 on the Pauling scale.
11 | Periodic Table | Down a group, the atomic radius generally: | increases | decreases | stays the same | first falls and then rises | A new shell is added each time.
11 | Chemical Bonding | The shape of a methane molecule is: | tetrahedral | square planar | trigonal planar | pyramidal | Four bond pairs spread to 109.5°.
11 | Chemical Bonding | The hybridisation of carbon in ethyne is: | sp | sp² | sp³ | dsp² | Each carbon has two sigma bonds and no lone pair.
11 | Chemical Bonding | The number of sigma bonds in ethene, $C_2H_4$, is: | 5 | 4 | 6 | 1 | Four C–H bonds and one C–C bond.
11 | Chemical Bonding | Water boils at a much higher temperature than $H_2S$ because of: | hydrogen bonding | ionic bonding | its higher molar mass | metallic bonding | O–H groups form strong hydrogen bonds.
11 | States of Matter | At constant temperature, the volume of a gas is inversely proportional to pressure. This is: | Boyle’s law | Charles’s law | Avogadro’s law | Graham’s law | $PV$ is constant.
11 | Hydrocarbons | The general formula of alkanes is: | $C_nH_{2n+2}$ | $C_nH_{2n}$ | $C_nH_{2n-2}$ | $C_nH_n$ | Methane, $CH_4$, fits with n = 1.
11 | Hydrocarbons | Which compound turns bromine water colourless quickly? | Ethene | Ethane | Propane | Methane | Bromine adds across the double bond.
11 | Organic Chemistry | The functional group in alcohols is: | –OH | –CHO | –COOH | –NH₂ | Ethanol is $C_2H_5OH$.
12 | Solid State | The coordination number of each atom in a body-centred cubic lattice is: | 8 | 6 | 12 | 4 | The centre atom touches eight corner atoms.
12 | Solid State | The number of atoms in one body-centred cubic unit cell is: | 2 | 1 | 4 | 8 | $8 \\times 1/8 + 1 = 2$.
12 | Solutions | Adding a non-volatile solute to water makes its boiling point: | rise | fall | stay the same | become zero | The vapour pressure falls, so more heat is needed.
12 | Solutions | The van ’t Hoff factor of NaCl, fully dissociated, is: | 2 | 1 | 3 | 4 | It gives two ions.
12 | Ionic Equilibria | A solution that resists a change in pH is called a: | buffer | catalyst | colloid | saturated solution | Acetic acid with sodium acetate is one.
12 | Ionic Equilibria | The conjugate base of $H_2SO_4$ is: | $HSO_4^-$ | $SO_4^{2-}$ | $H_3SO_4^+$ | $H_2SO_3$ | It forms when one proton is lost.
12 | Thermodynamics | For a spontaneous process at constant temperature and pressure, $\\Delta G$ is: | negative | positive | zero | infinite | The free energy falls.
12 | Thermodynamics | In an exothermic reaction, $\\Delta H$ is: | negative | positive | zero | always 1 | Heat is given out.
12 | Electrochemistry | In a galvanic cell, oxidation takes place at the: | anode | cathode | salt bridge | voltmeter | Electrons leave from the anode.
12 | Chemical Kinetics | A catalyst speeds up a reaction by: | lowering the activation energy | raising the temperature | changing $\\Delta H$ | using up the product | It gives an easier path.
12 | Chemical Kinetics | The unit of the rate constant of a first-order reaction is: | $s^{-1}$ | $mol\\ L^{-1}s^{-1}$ | $L\\ mol^{-1}s^{-1}$ | no unit | The rate divided by concentration leaves 1/time.
12 | p-Block Elements | Which noble gas is used in advertising signs for its red-orange glow? | Neon | Helium | Argon | Krypton | Neon glows red-orange in a discharge tube.
12 | p-Block Elements | The gas made in the Haber process is: | ammonia | chlorine | sulphur dioxide | oxygen | Nitrogen and hydrogen combine over iron.
12 | Transition Elements | Most compounds of transition metals are coloured because of: | d–d transitions | ionic size | nuclear decay | s–s overlap | Partly filled d orbitals absorb visible light.
12 | Coordination Compounds | The coordination number of cobalt in $[Co(NH_3)_6]^{3+}$ is: | 6 | 3 | 4 | 9 | Six ammonia molecules are attached.
12 | Halogen Derivatives | Chloroform is stored in dark bottles because in light and air it forms: | phosgene | methane | acetone | ethanol | $COCl_2$ is poisonous.
12 | Alcohols and Phenols | Phenol gives a violet colour with: | neutral $FeCl_3$ | bromine water | $NaHCO_3$ | Tollens’ reagent | This is a test for phenols.
12 | Aldehydes and Ketones | Which compound gives the iodoform test? | Acetone | Methanol | Benzaldehyde | Formaldehyde | It has the $CH_3CO-$ group.
12 | Amines | Aniline is a: | primary aromatic amine | secondary amine | tertiary amine | amide | $-NH_2$ is joined to a benzene ring.
12 | Biomolecules | Glucose and fructose are: | isomers | the same compound | polymers | disaccharides | Both are $C_6H_{12}O_6$.
12 | Polymers | The monomer of polythene is: | ethene | propene | styrene | vinyl chloride | Polythene is poly(ethene).
12 | Polymers | Natural rubber is a polymer of: | isoprene | chloroprene | butadiene | styrene | It is cis-polyisoprene.
12 | Green Chemistry | Which gas is the main cause of acid rain, with oxides of nitrogen? | Sulphur dioxide | Carbon monoxide | Methane | Ozone | It forms sulphuric acid in the air.`;
const BIO = `
11 | Living World | The basic unit of classification is the: | species | genus | family | order | Members of a species can breed together.
11 | Living World | In binomial names, the first word is the: | genus | species | family | class | In Homo sapiens, Homo is the genus.
11 | Biological Classification | Bacteria belong to the kingdom: | Monera | Protista | Fungi | Plantae | They have no true nucleus.
11 | Biological Classification | The cell wall of most fungi is made of: | chitin | cellulose | pectin | lignin | Cellulose is found in plants.
11 | Plant Kingdom | Plants with seeds that are not enclosed in a fruit are: | gymnosperms | angiosperms | bryophytes | pteridophytes | Cycas and Pinus are examples.
11 | Plant Kingdom | Which plants are called the amphibians of the plant kingdom? | Bryophytes | Algae | Gymnosperms | Angiosperms | They live on land but need water to reproduce.
11 | Animal Kingdom | Which group of animals has a notochord at some stage of life? | Chordates | Molluscs | Arthropods | Annelids | It gives the group its name.
11 | Animal Kingdom | The largest phylum of animals is: | Arthropoda | Mollusca | Chordata | Annelida | It includes insects, spiders and crabs.
11 | Animal Kingdom | Which of these is a mammal? | Bat | Penguin | Shark | Crocodile | Bats feed their young on milk.
11 | Plant Anatomy | Water is carried up a plant by the: | xylem | phloem | cortex | epidermis | Phloem carries food.
11 | Plant Anatomy | Food made in the leaves is carried by the: | phloem | xylem | pith | cambium | It moves as sucrose.
11 | Plant Anatomy | The gaps in a leaf through which gases pass are the: | stomata | lenticels | hydathodes | root hairs | Guard cells open and close them.
11 | Cell Structure | The “powerhouse” that makes most ATP is the: | mitochondrion | nucleus | vacuole | ribosome | Aerobic respiration takes place there.
11 | Cell Structure | Protein synthesis takes place on: | ribosomes | lysosomes | centrioles | peroxisomes | They read mRNA.
11 | Cell Structure | Which organelle has digestive enzymes? | Lysosome | Chloroplast | Ribosome | Centrosome | It breaks down worn-out parts.
11 | Cell Structure | The model that describes the cell membrane is the: | fluid mosaic model | lock and key model | double helix model | sliding filament model | Singer and Nicolson proposed it in 1972.
11 | Cell Structure | Which structure is found in plant cells but not in animal cells? | Cell wall | Nucleus | Mitochondrion | Golgi complex | It is made mainly of cellulose.
11 | Cell Division | Chromosomes line up at the middle of the cell in: | metaphase | prophase | anaphase | telophase | They form the metaphase plate.
11 | Cell Division | DNA is copied in which phase of the cell cycle? | S phase | G1 phase | G2 phase | M phase | S stands for synthesis.
11 | Cell Division | How many daughter cells does one cell give by meiosis? | 4 | 2 | 3 | 8 | Each has half the chromosomes.
11 | Cell Division | Crossing over takes place in: | pachytene | leptotene | diakinesis | zygotene | It happens in prophase I of meiosis.
11 | Biomolecules | Enzymes are mostly: | proteins | lipids | sugars | vitamins | A few are RNA.
11 | Biomolecules | Which is the storage carbohydrate in animals? | Glycogen | Starch | Cellulose | Chitin | It is stored in the liver and muscles.
11 | Biomolecules | The bond that joins two amino acids is: | a peptide bond | a glycosidic bond | an ester bond | a hydrogen bond | One molecule of water is removed.
11 | Photosynthesis | The light reactions take place in the: | thylakoid membranes | stroma | cytoplasm | outer membrane | The Calvin cycle runs in the stroma.
11 | Photosynthesis | The first stable product of the C3 cycle is: | 3-phosphoglyceric acid | oxaloacetic acid | glucose | pyruvic acid | It has three carbon atoms.
11 | Photosynthesis | Which colour of light is least used in photosynthesis? | Green | Red | Blue | Violet | Leaves reflect it, so they look green.
11 | Respiration | Glycolysis takes place in the: | cytoplasm | mitochondrial matrix | nucleus | chloroplast | It splits glucose into pyruvate.
11 | Respiration | The net gain of ATP in glycolysis is: | 2 | 4 | 36 | 8 | Four are made and two are used.
11 | Plant Growth | Which hormone makes fruit ripen? | Ethylene | Auxin | Gibberellin | Cytokinin | It is a gas.
11 | Plant Growth | Shoots bend towards light because of: | auxin | ethylene | abscisic acid | cytokinin | It gathers on the shaded side.
11 | Digestion | Digestion of starch begins in the: | mouth | stomach | small intestine | large intestine | Salivary amylase acts on it.
11 | Digestion | Bile is made in the: | liver | gall bladder | pancreas | stomach | The gall bladder only stores it.
11 | Digestion | Most digested food is absorbed in the: | small intestine | stomach | large intestine | oesophagus | Villi give a large surface.
11 | Digestion | Pepsin acts on: | proteins | fats | starch | vitamins | It works in the acid of the stomach.
11 | Breathing | Exchange of gases in the lungs takes place in the: | alveoli | bronchi | trachea | larynx | Their walls are one cell thick.
11 | Breathing | The main muscle used in breathing is the: | diaphragm | biceps | triceps | heart muscle | It flattens when we breathe in.
12 | Circulation | The number of chambers in the human heart is: | 4 | 2 | 3 | 5 | Two atria and two ventricles.
12 | Circulation | Which blood vessel carries oxygenated blood from the lungs to the heart? | Pulmonary vein | Pulmonary artery | Vena cava | Coronary vein | It is the only vein of an adult that does.
12 | Circulation | Blood clotting is helped by: | platelets | red cells | lymph | haemoglobin | They gather at the wound.
12 | Circulation | The universal donor blood group for red cells is: | O negative | AB positive | A positive | B negative | It has no A, B or Rh antigen.
12 | Circulation | The normal resting heart rate of an adult is about: | 72 beats a minute | 30 beats a minute | 120 beats a minute | 150 beats a minute | The healthy range is about 60 to 100.
12 | Excretion | The working unit of the kidney is the: | nephron | neuron | alveolus | villus | Each kidney has about a million.
12 | Excretion | The main nitrogenous waste of humans is: | urea | ammonia | uric acid | creatine | It is made in the liver.
12 | Excretion | Filtration of blood in the kidney takes place in the: | glomerulus | loop of Henle | collecting duct | ureter | High pressure forces water and small molecules out.
12 | Locomotion | The longest bone in the human body is the: | femur | tibia | humerus | fibula | It is the thigh bone.
12 | Locomotion | The number of bones in an adult human is: | 206 | 200 | 212 | 300 | Babies have more, and some join as they grow.
12 | Locomotion | Which ion starts muscle contraction? | Calcium | Sodium | Chloride | Iodide | It is released from the sarcoplasmic reticulum.
12 | Nervous System | The part of the brain that controls balance is the: | cerebellum | cerebrum | medulla | thalamus | It also smooths movement.
12 | Nervous System | The gap between two neurons is called a: | synapse | axon | dendrite | myelin sheath | Neurotransmitters cross it.
12 | Nervous System | Breathing and heartbeat are controlled by the: | medulla oblongata | cerebellum | cerebrum | pituitary | It is at the base of the brain.
12 | Hormones | Insulin is made by the: | pancreas | liver | thyroid | adrenal gland | Beta cells of the islets make it.
12 | Hormones | Lack of iodine in food causes: | goitre | rickets | scurvy | night blindness | The thyroid swells.
12 | Hormones | The “fight or flight” hormone is: | adrenaline | insulin | thyroxine | oestrogen | The adrenal glands release it.
12 | Hormones | Which gland controls many other glands? | Pituitary | Thymus | Pineal | Parathyroid | It is called the master gland.
12 | Nutrition | Scurvy is caused by lack of: | vitamin C | vitamin A | vitamin D | vitamin K | Citrus fruits prevent it.
12 | Nutrition | Night blindness is caused by lack of: | vitamin A | vitamin B12 | vitamin C | vitamin E | It is needed for rhodopsin in the eye.
12 | Reproduction in Plants | The male gametes of a flowering plant are carried in the: | pollen grain | ovule | stigma | sepal | The pollen tube takes them to the ovule.
12 | Reproduction in Plants | Double fertilisation is found in: | angiosperms | gymnosperms | mosses | ferns | One gamete meets the egg and the other the polar nuclei.
12 | Reproduction in Plants | After fertilisation, the ovary becomes the: | fruit | seed | embryo | endosperm | Ovules become seeds.
12 | Reproduction in Plants | Pollination by wind is called: | anemophily | entomophily | hydrophily | ornithophily | Grasses and maize are examples.
12 | Human Reproduction | Fertilisation in humans normally takes place in the: | fallopian tube | uterus | ovary | cervix | The embryo then moves to the uterus.
12 | Human Reproduction | The organ that feeds the developing baby is the: | placenta | ovary | bladder | liver of the baby | It passes oxygen and food from the mother.
12 | Human Reproduction | The number of chromosomes in a human egg cell is: | 23 | 46 | 22 | 44 | A gamete has half the body number.
12 | Inheritance | Who is called the father of genetics? | Gregor Mendel | Charles Darwin | Hugo de Vries | T. H. Morgan | He worked with pea plants.
12 | Inheritance | A test cross is made between an unknown plant and one that is: | homozygous recessive | homozygous dominant | heterozygous | sterile | The offspring then show the unknown genes.
12 | Inheritance | The sex chromosomes of a human male are: | XY | XX | XO | YY | The Y chromosome comes from the father.
12 | Inheritance | Colour blindness is a: | sex-linked recessive trait | sex-linked dominant trait | trait on chromosome 21 | result of poor diet | The gene is on the X chromosome.
12 | Inheritance | Down syndrome is caused by an extra copy of chromosome: | 21 | 18 | 13 | X | It is trisomy 21.
12 | Inheritance | A child with blood group O can have parents who are: | both heterozygous A | AB and O | both AB | AB and A | Each parent must be able to pass on the O allele.
12 | Inheritance | ABO blood groups are an example of: | multiple alleles | polyploidy | linkage | mutation | There are three alleles: $I^A$, $I^B$ and $i$.
12 | Molecular Basis of Inheritance | The sugar in DNA is: | deoxyribose | ribose | glucose | fructose | RNA has ribose.
12 | Molecular Basis of Inheritance | Which base is found in RNA but not in DNA? | Uracil | Thymine | Adenine | Guanine | It takes the place of thymine.
12 | Molecular Basis of Inheritance | Making mRNA from DNA is called: | transcription | translation | replication | transformation | Translation makes protein from mRNA.
12 | Molecular Basis of Inheritance | The start codon is: | AUG | UAA | UAG | UGA | The other three are stop codons.
12 | Molecular Basis of Inheritance | How many bases make one codon? | 3 | 2 | 4 | 1 | Three bases code for one amino acid.
12 | Molecular Basis of Inheritance | Who proposed the double helix model of DNA in 1953? | Watson and Crick | Hershey and Chase | Beadle and Tatum | Jacob and Monod | They used X-ray pictures by Franklin and Wilkins.
12 | Evolution | The theory of natural selection was given by: | Charles Darwin | Jean-Baptiste Lamarck | Louis Pasteur | Robert Hooke | He published it in 1859.
12 | Evolution | The wing of a bat and the arm of a human are: | homologous organs | analogous organs | vestigial organs | unrelated organs | They share one basic plan with different uses.
12 | Evolution | The wings of a bird and of an insect are: | analogous organs | homologous organs | vestigial organs | fossil organs | They do the same work but have different origins.
12 | Health and Disease | Malaria is spread by the female: | Anopheles mosquito | Aedes mosquito | Culex mosquito | housefly | Aedes spreads dengue.
12 | Health and Disease | Typhoid is caused by a: | bacterium | virus | fungus | protozoan | It is Salmonella typhi.
12 | Health and Disease | HIV mainly attacks: | helper T cells | red blood cells | platelets | nerve cells | This weakens the immune system.
12 | Health and Disease | Antibodies are made by: | B lymphocytes | red blood cells | platelets | neurons | They mature into plasma cells.
12 | Health and Disease | The first vaccine, against smallpox, was made by: | Edward Jenner | Louis Pasteur | Alexander Fleming | Robert Koch | He used cowpox in 1796.
12 | Microbes in Human Welfare | Curd is formed from milk by: | Lactobacillus | yeast | Rhizobium | Penicillium | It makes lactic acid.
12 | Microbes in Human Welfare | Yeast is used in making bread because it gives out: | carbon dioxide | oxygen | nitrogen | hydrogen | The gas makes the dough rise.
12 | Microbes in Human Welfare | Penicillin was discovered by: | Alexander Fleming | Louis Pasteur | Robert Koch | Selman Waksman | He noticed it in 1928.
12 | Microbes in Human Welfare | Rhizobium helps leguminous plants by: | fixing nitrogen | storing water | killing insects | making sugar | It lives in root nodules.
12 | Biotechnology | Enzymes that cut DNA at set places are: | restriction enzymes | ligases | polymerases | lipases | They are called molecular scissors.
12 | Biotechnology | PCR is used to: | make many copies of DNA | cut DNA | read proteins | store cells | It is the polymerase chain reaction.
12 | Biotechnology | Bt cotton is protected against: | bollworms | drought | frost | weeds | A bacterial gene makes a toxin that kills them.
12 | Ecosystems | Green plants in a food chain are the: | producers | consumers | decomposers | predators | They make their own food.
12 | Ecosystems | The flow of energy in an ecosystem is: | in one direction | circular | in both directions | random | It is lost as heat at each level.
12 | Ecosystems | Bacteria and fungi that break down dead matter are: | decomposers | producers | herbivores | parasites | They return nutrients to the soil.
12 | Populations | A relation in which both species gain is: | mutualism | parasitism | predation | competition | Lichens are an example.
12 | Biodiversity | A species found only in one area is: | endemic | extinct | exotic | migratory | The lion-tailed macaque of the Western Ghats is one.
12 | Biodiversity | Which of these is ex situ conservation? | Zoological park | National park | Wildlife sanctuary | Biosphere reserve | The animals are kept outside their natural home.
12 | Environment | The ozone layer protects us from: | ultraviolet rays | infrared rays | radio waves | visible light | It absorbs most of them.
12 | Environment | Which gas adds the most to global warming from human activity? | Carbon dioxide | Oxygen | Nitrogen | Argon | It comes mainly from burning fuels.`;

const lines = (t) => t.trim().split('\n').map((l) => l.split(' | ').map((x) => x.trim()));
const LEVEL = ['easy', 'medium', 'easy', 'medium', 'hard'];
/** Every written question, with the right answer placed at a steady but mixed position. */
export function written() {
  const out = []; let n = 0;
  const add = (subject, cls, chapter, body, right, wrong, explanation, difficulty) => { const at = (n * 7 + body.length) % 4; const options = [...wrong]; options.splice(at, 0, right); out.push({ subject, cls, chapter, difficulty: difficulty || LEVEL[n % 5], body, options, answer: at, qtype: 'single', key: null, explanation }); n++; };
  const both = (i) => (i % 2 ? 'English' : 'Verbal Ability');
  const pairs = (text, sep, chapter, ask, why) => { const l = text.split(sep).map((x) => x.split('=')); l.forEach(([a, b], i) => add(both(i), null, chapter, ask(a), b, [5, 9, 14].map((k) => l[(i + k) % l.length][1]), why(a, b))); };
  pairs(SYN, ',', 'Synonyms', (w) => `Choose the word closest in meaning to “${w}”.`, (a, b) => `“${a}” means “${b.toLowerCase()}”.`);
  pairs(ANT, ',', 'Antonyms', (w) => `Choose the word opposite in meaning to “${w}”.`, (a, b) => `The opposite of “${a.toLowerCase()}” is “${b.toLowerCase()}”.`);
  pairs(ONE, ';', 'One Word', (w) => `Choose one word for: ${w}.`, (a, b) => `“${b}” means this.`);
  pairs(IDIOM, ';', 'Idioms', (w) => `What does “${w}” mean?`, (a, b) => `“${a}” means: ${b[0].toLowerCase()}${b.slice(1)}.`);
  SPELL.split(';').forEach((l, i) => { const [r, ...w] = l.split(','); add(both(i), null, 'Spelling', `Choose the correct spelling (${r[0]}…, ${r.length} letters).`, r, w, `The correct spelling is “${r}”.`); });
  lines(ENG).forEach(([ch, b, r, w1, w2, w3, e], i) => add(both(i), null, ch, b, r, [w1, w2, w3], e));
  RC.forEach(([p, qs], k) => qs.forEach(([b, r, w, e]) => add(k === 2 ? 'English' : 'Verbal Ability', null, 'Reading Comprehension', `Read the passage and answer.\n\n${p}\n\n${b}`, r, w, e, 'medium')));
  lines(GK).forEach(([ch, b, r, w1, w2, w3, e]) => add('General Knowledge', null, ch, b, r, [w1, w2, w3], e));
  lines(COMP).forEach(([ch, b, r, w1, w2, w3, e]) => add('Computer Concepts', null, ch, b, r, [w1, w2, w3], e));
  for (const [s, t] of [['Chemistry', CHEM], ['Biology', BIO]]) lines(t).forEach(([c, ch, b, r, w1, w2, w3, e]) => add(s, Number(c), ch, b, r, [w1, w2, w3], e));
  return out;
}
