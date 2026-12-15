// Starts the 5 AbdoLens apps at once:  npm run start:all
//   gateway (login) http://localhost:4200   nurse 4201   doctor 4202   lab 4203   radiologist 4204
// Ctrl+C stops all of them. The ports are set in angular.json.
import { spawn } from 'node:child_process';

const apps = ['gateway', 'nurse', 'doctor', 'lab', 'radiologist'];
const children = apps.map((app) => {
  const child = spawn(`npx ng serve ${app}`, { shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const tag = `[${app}]`.padEnd(14);
  const print = (data) => String(data).split(/\r?\n/).filter(Boolean).forEach((line) => console.log(tag, line));
  child.stdout.on('data', print);
  child.stderr.on('data', print);
  return child;
});

const stop = () => {
  children.forEach((child) => child.kill());
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
console.log('Starting the 5 apps... when they are ready, open http://localhost:4200 and sign in.');
