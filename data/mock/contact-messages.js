// MOCK DATA — table: contact_messages (D14). status: new | read.
const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
module.exports = [
  { id: 'cm-1', user_id: null, name: 'Mariam Youssef', email: 'mariam.y@example.com', message: 'Do you ship to Germany? I would love to order two Sinai cushions for my mother.', status: 'new', created_at: ago(1) },
  { id: 'cm-2', user_id: 'u-laila', name: 'Laila Samir', email: 'laila@aseel.test', message: 'Can I change the address of my order AS-10477? I am moving next week.', status: 'new', created_at: ago(2) },
  { id: 'cm-3', user_id: null, name: 'Ahmed Kamal', email: 'ahmed.kamal@example.com', message: 'I run a crafts workshop in Luxor. How can our students sell on Aseel?', status: 'read', created_at: ago(9) },
];
