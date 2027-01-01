// What a student is preparing for, who it is for, and the exams that belong to it.
export const STREAMS = [
  ['Engineering', 'For Science students', ['MHTCET-PCM', 'JEE-MAIN', 'CUET-UG']], ['Pharmacy', 'For Science students', ['MHTCET-PCB', 'MHTCET-PCM']], ['Medical', 'For Science students', ['NEET-UG']],
  ['MBA', 'All branches', ['MAH-MBA', 'MAH-MBA-OLD']], ['MCA', 'All branches', ['MAH-MCA']], ['BBA', 'All branches', ['MAH-BBA']], ['BCA', 'All branches', ['MAH-BCA']],
];
export const examsFor = (stream, exams) => { const s = STREAMS.find((x) => x[0] === stream); const l = s ? s[2].map((c) => exams.find((e) => e.code === c)).filter(Boolean) : []; return l.length ? l : exams; };
