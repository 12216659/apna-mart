// States and Union Territories of India, each with its main cities and towns (seller registration).
// The city list is not exhaustive: the form also lets a seller type a city that is not listed.
// supabase/functions/api/places.js keeps the same state names for the server-side check.

const PLACES = {
  'Andhra Pradesh': ['Amaravati', 'Anantapur', 'Bhimavaram', 'Chittoor', 'Eluru', 'Guntur', 'Hindupur', 'Kadapa', 'Kakinada', 'Kurnool', 'Machilipatnam', 'Nandyal', 'Nellore', 'Ongole', 'Proddatur', 'Rajahmundry', 'Srikakulam', 'Tenali', 'Tirupati', 'Vijayawada', 'Visakhapatnam', 'Vizianagaram'],
  'Arunachal Pradesh': ['Aalo', 'Bomdila', 'Itanagar', 'Naharlagun', 'Namsai', 'Pasighat', 'Roing', 'Tawang', 'Tezu', 'Ziro'],
  Assam: ['Bongaigaon', 'Dhubri', 'Dibrugarh', 'Diphu', 'Dispur', 'Goalpara', 'Guwahati', 'Jorhat', 'Karimganj', 'Nagaon', 'North Lakhimpur', 'Silchar', 'Sivasagar', 'Tezpur', 'Tinsukia'],
  Bihar: ['Arrah', 'Begusarai', 'Bettiah', 'Bhagalpur', 'Bihar Sharif', 'Buxar', 'Chhapra', 'Darbhanga', 'Gaya', 'Hajipur', 'Katihar', 'Kishanganj', 'Motihari', 'Munger', 'Muzaffarpur', 'Patna', 'Purnia', 'Saharsa', 'Sasaram', 'Siwan'],
  Chhattisgarh: ['Ambikapur', 'Bhilai', 'Bilaspur', 'Chirmiri', 'Dhamtari', 'Durg', 'Jagdalpur', 'Korba', 'Mahasamund', 'Raigarh', 'Raipur', 'Rajnandgaon'],
  Goa: ['Bicholim', 'Canacona', 'Curchorem', 'Mapusa', 'Margao', 'Panaji', 'Ponda', 'Quepem', 'Valpoi', 'Vasco da Gama'],
  Gujarat: ['Ahmedabad', 'Anand', 'Bharuch', 'Bhavnagar', 'Bhuj', 'Gandhidham', 'Gandhinagar', 'Godhra', 'Jamnagar', 'Junagadh', 'Mehsana', 'Morbi', 'Nadiad', 'Navsari', 'Palanpur', 'Porbandar', 'Rajkot', 'Surat', 'Surendranagar', 'Vadodara', 'Valsad', 'Vapi'],
  Haryana: ['Ambala', 'Bahadurgarh', 'Bhiwani', 'Faridabad', 'Gurugram', 'Hisar', 'Jind', 'Kaithal', 'Karnal', 'Palwal', 'Panchkula', 'Panipat', 'Rewari', 'Rohtak', 'Sirsa', 'Sonipat', 'Thanesar', 'Yamunanagar'],
  'Himachal Pradesh': ['Baddi', 'Bilaspur', 'Chamba', 'Dharamshala', 'Hamirpur', 'Kangra', 'Kullu', 'Manali', 'Mandi', 'Nahan', 'Palampur', 'Shimla', 'Solan', 'Una'],
  Jharkhand: ['Bokaro Steel City', 'Chaibasa', 'Deoghar', 'Dhanbad', 'Dumka', 'Giridih', 'Hazaribagh', 'Jamshedpur', 'Medininagar', 'Phusro', 'Ramgarh', 'Ranchi'],
  Karnataka: ['Ballari', 'Belagavi', 'Bengaluru', 'Bidar', 'Chikkamagaluru', 'Chitradurga', 'Davanagere', 'Dharwad', 'Gadag', 'Hassan', 'Hosapete', 'Hubballi', 'Kalaburagi', 'Kolar', 'Mandya', 'Mangaluru', 'Mysuru', 'Raichur', 'Shivamogga', 'Tumakuru', 'Udupi', 'Vijayapura'],
  Kerala: ['Alappuzha', 'Kalpetta', 'Kannur', 'Kasaragod', 'Kochi', 'Kollam', 'Kottayam', 'Kozhikode', 'Malappuram', 'Manjeri', 'Palakkad', 'Pathanamthitta', 'Thiruvananthapuram', 'Thodupuzha', 'Thrissur', 'Tirur'],
  'Madhya Pradesh': ['Bhind', 'Bhopal', 'Burhanpur', 'Chhindwara', 'Damoh', 'Dewas', 'Guna', 'Gwalior', 'Indore', 'Jabalpur', 'Katni', 'Khandwa', 'Mandsaur', 'Morena', 'Neemuch', 'Ratlam', 'Rewa', 'Sagar', 'Satna', 'Shivpuri', 'Singrauli', 'Ujjain', 'Vidisha'],
  Maharashtra: ['Ahilyanagar (Ahmednagar)', 'Akola', 'Amravati', 'Bhiwandi', 'Chandrapur', 'Chhatrapati Sambhajinagar (Aurangabad)', 'Dharashiv (Osmanabad)', 'Dhule', 'Jalgaon', 'Kalyan', 'Kolhapur', 'Latur', 'Mumbai', 'Nagpur', 'Nanded', 'Nashik', 'Navi Mumbai', 'Parbhani', 'Pimpri-Chinchwad', 'Pune', 'Ratnagiri', 'Sangli', 'Satara', 'Solapur', 'Thane', 'Vasai-Virar', 'Wardha'],
  Manipur: ['Bishnupur', 'Churachandpur', 'Imphal', 'Kakching', 'Moreh', 'Senapati', 'Tamenglong', 'Thoubal', 'Ukhrul'],
  Meghalaya: ['Baghmara', 'Jowai', 'Nongpoh', 'Nongstoin', 'Resubelpara', 'Shillong', 'Tura', 'Williamnagar'],
  Mizoram: ['Aizawl', 'Champhai', 'Kolasib', 'Lawngtlai', 'Lunglei', 'Mamit', 'Saiha', 'Serchhip'],
  Nagaland: ['Chumoukedima', 'Dimapur', 'Kohima', 'Mokokchung', 'Mon', 'Phek', 'Tuensang', 'Wokha', 'Zunheboto'],
  Odisha: ['Angul', 'Balasore', 'Bargarh', 'Baripada', 'Berhampur', 'Bhadrak', 'Bhubaneswar', 'Cuttack', 'Dhenkanal', 'Jeypore', 'Jharsuguda', 'Kendrapara', 'Koraput', 'Paradip', 'Puri', 'Rayagada', 'Rourkela', 'Sambalpur'],
  Punjab: ['Abohar', 'Amritsar', 'Barnala', 'Batala', 'Bathinda', 'Faridkot', 'Firozpur', 'Hoshiarpur', 'Jalandhar', 'Kapurthala', 'Khanna', 'Ludhiana', 'Malerkotla', 'Moga', 'Mohali', 'Muktsar', 'Pathankot', 'Patiala', 'Phagwara', 'Rajpura', 'Sangrur'],
  Rajasthan: ['Ajmer', 'Alwar', 'Banswara', 'Barmer', 'Beawar', 'Bharatpur', 'Bhilwara', 'Bikaner', 'Chittorgarh', 'Dungarpur', 'Hanumangarh', 'Jaipur', 'Jaisalmer', 'Jhunjhunu', 'Jodhpur', 'Kishangarh', 'Kota', 'Nagaur', 'Pali', 'Sawai Madhopur', 'Sikar', 'Sri Ganganagar', 'Tonk', 'Udaipur'],
  Sikkim: ['Gangtok', 'Gyalshing', 'Jorethang', 'Mangan', 'Namchi', 'Pakyong', 'Rangpo', 'Singtam', 'Soreng'],
  'Tamil Nadu': ['Chennai', 'Coimbatore', 'Cuddalore', 'Dindigul', 'Erode', 'Hosur', 'Kanchipuram', 'Karur', 'Kumbakonam', 'Madurai', 'Nagercoil', 'Namakkal', 'Pollachi', 'Pudukkottai', 'Rajapalayam', 'Salem', 'Sivakasi', 'Thanjavur', 'Thoothukudi', 'Tiruchirappalli', 'Tirunelveli', 'Tiruppur', 'Tiruvannamalai', 'Udhagamandalam (Ooty)', 'Vellore'],
  Telangana: ['Adilabad', 'Bhongir', 'Gadwal', 'Hanamkonda', 'Hyderabad', 'Jagtial', 'Kamareddy', 'Karimnagar', 'Khammam', 'Kothagudem', 'Mahbubnagar', 'Mancherial', 'Medak', 'Miryalaguda', 'Nalgonda', 'Nirmal', 'Nizamabad', 'Ramagundam', 'Sangareddy', 'Secunderabad', 'Siddipet', 'Suryapet', 'Vikarabad', 'Wanaparthy', 'Warangal', 'Zaheerabad'],
  Tripura: ['Agartala', 'Ambassa', 'Belonia', 'Dharmanagar', 'Kailashahar', 'Khowai', 'Sabroom', 'Teliamura', 'Udaipur'],
  'Uttar Pradesh': ['Agra', 'Aligarh', 'Amroha', 'Ayodhya', 'Azamgarh', 'Badaun', 'Bahraich', 'Ballia', 'Banda', 'Bareilly', 'Basti', 'Bulandshahr', 'Deoria', 'Etah', 'Etawah', 'Farrukhabad', 'Fatehpur', 'Firozabad', 'Ghaziabad', 'Gonda', 'Gorakhpur', 'Greater Noida', 'Hapur', 'Hardoi', 'Hathras', 'Jaunpur', 'Jhansi', 'Kanpur', 'Lakhimpur', 'Lalitpur', 'Lucknow', 'Mathura', 'Mau', 'Meerut', 'Mirzapur', 'Moradabad', 'Muzaffarnagar', 'Noida', 'Orai', 'Pilibhit', 'Prayagraj', 'Raebareli', 'Rampur', 'Saharanpur', 'Sambhal', 'Shahjahanpur', 'Sitapur', 'Sultanpur', 'Unnao', 'Varanasi'],
  Uttarakhand: ['Almora', 'Dehradun', 'Haldwani', 'Haridwar', 'Kashipur', 'Kotdwar', 'Mussoorie', 'Nainital', 'Pithoragarh', 'Ramnagar', 'Rishikesh', 'Roorkee', 'Rudrapur', 'Srinagar'],
  'West Bengal': ['Asansol', 'Baharampur', 'Balurghat', 'Bally', 'Bankura', 'Barasat', 'Bardhaman', 'Bhatpara', 'Chinsurah', 'Cooch Behar', 'Darjeeling', 'Durgapur', 'English Bazar (Malda)', 'Habra', 'Haldia', 'Howrah', 'Jalpaiguri', 'Kalyani', 'Kharagpur', 'Kolkata', 'Krishnanagar', 'Medinipur', 'Purulia', 'Raiganj', 'Shantipur', 'Siliguri'],
  // Union Territories
  'Andaman and Nicobar Islands': ['Car Nicobar', 'Diglipur', 'Mayabunder', 'Rangat', 'Sri Vijaya Puram (Port Blair)'],
  Chandigarh: ['Chandigarh'],
  'Dadra and Nagar Haveli and Daman and Diu': ['Daman', 'Diu', 'Silvassa'],
  Delhi: ['Delhi', 'New Delhi'],
  'Jammu and Kashmir': ['Anantnag', 'Baramulla', 'Budgam', 'Doda', 'Ganderbal', 'Jammu', 'Kathua', 'Kupwara', 'Poonch', 'Pulwama', 'Rajouri', 'Samba', 'Sopore', 'Srinagar', 'Udhampur'],
  Ladakh: ['Kargil', 'Leh'],
  Lakshadweep: ['Agatti', 'Amini', 'Andrott', 'Kalpeni', 'Kavaratti', 'Minicoy'],
  Puducherry: ['Karaikal', 'Mahe', 'Puducherry', 'Yanam'],
};

/** All 28 states and 8 Union Territories, A–Z. */
export const INDIAN_STATES = Object.keys(PLACES).sort((a, b) => a.localeCompare(b));

/** Listed cities of a state, A–Z ([] for an unknown state). */
export const citiesOf = (state) => [...(PLACES[state] || [])].sort((a, b) => a.localeCompare(b));
