// DEV-ONLY sample stores for the mock backend (Ameerpet / SR Nagar, Hyderabad).
// They exist so the service-range rule and the store screens have something to find while the real
// backend is being built. Search "Ameerpet" in the location picker to land near them.
// No ratings or delivery-time estimates are given: the UI must hide those when absent.
export const DEV_AREA = { label: 'Ameerpet, Hyderabad', latitude: 17.4375, longitude: 78.4483 };

const HOURS = (open, close) => ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => ({ day, open, close }));

export const SEED_STORES = [
  {
    id: 'st_dev1',
    name: 'Sri Lakshmi Kirana (dev sample)',
    category: 'Grocery',
    latitude: 17.4381,
    longitude: 78.4479,
    isOpen: true,
    address: 'Shop 4, Ameerpet Main Road, Ameerpet, Hyderabad 500016',
    hours: HOURS('07:00', '22:00'),
    hoursLabel: '7:00 AM – 10:00 PM',
    minOrderAmount: 100,
    delivery: { available: true, fee: 20, feeLabel: '₹20 delivery fee', description: 'Delivered by the store' },
    pickup: { available: true, fee: 0, instructions: 'Collect at the billing counter. Show your pickup OTP.' },
  },
  {
    id: 'st_dev2',
    name: 'Fresh Mart Supermarket (dev sample)',
    category: 'Supermarket',
    latitude: 17.4362,
    longitude: 78.4501,
    isOpen: true,
    address: 'Plot 12, Begumpet Road, Ameerpet, Hyderabad 500016',
    hours: HOURS('08:00', '23:00'),
    hoursLabel: '8:00 AM – 11:00 PM',
    minOrderAmount: 199,
    delivery: { available: true, fee: 0, feeLabel: 'Free delivery', description: 'Delivered by an Apna Mart partner' },
    pickup: { available: true, fee: 0, instructions: 'Pickup desk near Gate 2.' },
  },
  {
    id: 'st_dev3',
    name: 'Balaji General Stores (dev sample)',
    category: 'General store',
    latitude: 17.4399,
    longitude: 78.4458,
    isOpen: false,
    address: '1-8-22, Balkampet Road, Ameerpet, Hyderabad 500016',
    hours: HOURS('09:00', '21:00'),
    hoursLabel: '9:00 AM – 9:00 PM',
    minOrderAmount: 50,
    delivery: { available: false, fee: null, feeLabel: null, description: 'This store offers pickup only' },
    pickup: { available: true, fee: 0, instructions: 'Ask for your order at the counter.' },
  },
  {
    id: 'st_dev4',
    name: 'SR Nagar Daily Needs (dev sample)',
    category: 'Grocery',
    latitude: 17.4431,
    longitude: 78.4402,
    isOpen: true,
    address: 'SR Nagar Main Road, Hyderabad 500038',
    hours: HOURS('06:30', '21:30'),
    hoursLabel: '6:30 AM – 9:30 PM',
    minOrderAmount: 100,
    delivery: { available: true, fee: 15, feeLabel: '₹15 delivery fee', description: 'Delivered by the store' },
    pickup: { available: false, fee: null, instructions: null },
  },
];
