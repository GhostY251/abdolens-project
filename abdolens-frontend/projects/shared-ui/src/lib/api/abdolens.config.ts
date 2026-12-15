// Where everything runs on the development machine. Change it here only.
//   API   = the Express backend (abdolens-backend, `npm run dev`)
//   apps  = the 5 Angular apps (`ng serve <app>`), ports set in angular.json
export const ABDOLENS_CONFIG = {
  apiUrl: 'http://localhost:4000',
  gatewayUrl: 'http://localhost:4200',
  appUrls: {
    NURSE: 'http://localhost:4201',
    DOCTOR: 'http://localhost:4202',
    LAB: 'http://localhost:4203',
    RADIOLOGY: 'http://localhost:4204',
  },
} as const;

export type StaffRole = keyof typeof ABDOLENS_CONFIG.appUrls;

export interface StaffMember {
  id: string;
  staffCode: string;
  fullName: string;
  role: StaffRole;
}
