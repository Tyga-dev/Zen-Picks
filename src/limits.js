// Shared by the app and the server, so the price shown is the price charged. Change the numbers here.
export const FREE_PER_DAY=5;
export const PACK={credits:10,price:500}; // naira
export const today=()=>new Date(Date.now()+36e5).toISOString().slice(0,10); // Lagos date

// Rollover plans: one code per daily post, for this many posts.
export const ROLLOVER=[{days:5,price:2000},{days:10,price:3500},{days:15,price:5000}];
