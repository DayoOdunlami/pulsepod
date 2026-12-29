import type { PodColorId } from '../ble/protocol';

/** An age group, not an age: enough to pick questions, and nobody's birthday is stored. */
export type Age = 'tots' | 'small' | 'kids' | 'teens' | 'adult';
export const AGES: [Age, string][] = [['tots', '2 to 4'], ['small', '5 to 7'], ['kids', '8 to 11'], ['teens', '12 to 15'], ['adult', '16 and up']];
export const ageName = (a: Age) => AGES.find((x) => x[0] === a)![1];
/** The youngest age anyone has given. Nobody given one: the middle. */
export const youngest = (people: { age?: Age }[]): Age => AGES.find(([a]) => people.some((p) => p.age === a))?.[0] ?? 'kids';

/** What people call each pod colour. */
export const COLOUR: Record<PodColorId, string> = { blue: 'Blue', green: 'Green', amber: 'Orange', magenta: 'Pink', white: 'White', red: 'Red', yellow: 'Yellow', violet: 'Purple', cyan: 'Light blue' };
/** Pairs too alike on a glowing pod to be fair to a small child. */
const ALIKE: [PodColorId, PodColorId][] = [['amber', 'yellow'], ['amber', 'red'], ['magenta', 'violet'], ['magenta', 'red'], ['violet', 'blue'], ['white', 'yellow']];
export const alike = (a: PodColorId, b: PodColorId) => a === b || ALIKE.some((p) => p.includes(a) && p.includes(b));
export const THINGS: [string, PodColorId][] = [['a banana', 'yellow'], ['a lemon', 'yellow'], ['a baby chick', 'yellow'], ['a sunflower', 'yellow'], ['grass', 'green'], ['a frog', 'green'], ['broccoli', 'green'], ['a pea', 'green'], ['a cucumber', 'green'], ['the sky on a sunny day', 'blue'], ['a blueberry', 'blue'],
  ['a strawberry', 'red'], ['a tomato', 'red'], ['a fire engine', 'red'], ['a London bus', 'red'], ['a post box', 'red'], ['a carrot', 'amber'], ['a pumpkin', 'amber'], ['a flamingo', 'magenta'], ['snow', 'white'], ['milk', 'white'], ['a polar bear', 'white'], ['an aubergine', 'violet'], ['a plum', 'violet']];
export const MIXES: [string, PodColorId][] = [['What do red and yellow make', 'amber'], ['What do blue and yellow make', 'green'], ['What do red and blue make', 'violet'], ['What do red and white make', 'magenta'], ['Which traffic light means stop', 'red'], ['Which traffic light means go', 'green']];

// One on each line: the question, the right answer, then the wrong ones.
const read = (t: string) => t.trim().split('\n').map((l) => { const [q, right, ...wrong] = l.split('|').map((x) => x.trim()); return { q, right, wrong }; });
export const FACTS: Record<Age, { q: string; right: string; wrong: string[] }[]> = {
  tots: read(`
Who says moo|Cow|Duck|Cat
Who says woof|Dog|Fish|Sheep
Who says meow|Cat|Cow|Duck
Who says baa|Sheep|Dog|Lion
Who says quack|Duck|Horse|Cat
Who says oink|Pig|Bird|Dog
Who says roar|Lion|Rabbit|Duck
Who says neigh|Horse|Cat|Fish
Who says buzz|Bee|Cow|Dog
What goes on your feet|Shoes|A hat|Gloves
What goes on your head|A hat|Shoes|Socks
What keeps your hands warm|Gloves|Socks|Shoes
Where do fish live|In water|In a tree|In a car
What do birds have|Wings|Wheels|Shoes
Which one can you eat|Apple|Chair|Shoe
Which one can you drink|Milk|Sand|Socks
What do we sleep in|A bed|A bath|A bin
What do we wash in|A bath|A bed|A bag
Which one is the biggest|Elephant|Ant|Mouse
Which one is the smallest|Ant|Elephant|Horse
Which one is cold|Ice|Fire|Toast
Which one is hot|Fire|Ice|Snow
What comes after one, two|Three|Nine|Six
How many legs has a dog|Four|One|Ten
How many wheels has a bike|Two|Five|Nine
What do you see with|Eyes|Feet|Knees
What do you hear with|Ears|Toes|Knees
What do you smell with|Nose|Elbow|Feet
What shines in the day|The sun|A sock|A spoon
What falls from the clouds|Rain|Shoes|Apples
What cleans your teeth|Toothbrush|Spoon|Sock
What do you eat soup with|A spoon|A shoe|A pencil
Which one flies|Plane|Bus|Boat
Which one floats on the sea|Boat|Bus|Train
Which one goes on tracks|Train|Boat|Bike
Which one is round|Ball|Book|Door
What is a baby dog|Puppy|Kitten|Chick
What is a baby cat|Kitten|Puppy|Lamb
Which one has a long neck|Giraffe|Pig|Frog
Which one hops|Rabbit|Snake|Cow`),
  small: read(`
How many legs has a spider|8|6|4|10
How many legs has an insect|6|8|4|10
How many days in a week|7|5|10|12
How many months in a year|12|10|7|24
How many sides has a triangle|3|4|5|6
How many sides has a square|4|3|5|6
What is frozen water called|Ice|Steam|Sand|Oil
Which season comes after winter|Spring|Summer|Autumn
Which day comes after Monday|Tuesday|Sunday|Friday|Thursday
Which month is Christmas in|December|June|March|October
What do bees make|Honey|Milk|Jam|Butter
What do caterpillars turn into|Butterflies|Frogs|Birds|Spiders
What do tadpoles turn into|Frogs|Fish|Snakes|Ducks
Which bird cannot fly|Penguin|Robin|Owl|Pigeon
Which animal is the tallest|Giraffe|Lion|Pig|Zebra
What is a baby sheep|Lamb|Calf|Foal|Kitten
What is a baby cow|Calf|Lamb|Foal|Puppy
Which planet do we live on|Earth|Mars|Jupiter|Saturn
What is the sun|A star|A planet|A moon|A cloud
What is the capital of England|London|Leeds|York|Bristol
What is the opposite of hot|Cold|Wet|Big|Loud
What is the opposite of up|Down|Left|Over|Fast
Which one is a fruit|Pear|Potato|Carrot|Onion
What is the first letter of the alphabet|A|B|Z|E
What is the last letter of the alphabet|Z|A|X|Y
Which animal has a trunk|Elephant|Tiger|Bear|Horse
Who puts out fires|Firefighter|Baker|Dentist|Farmer
What do plants need to grow|Water|Toys|Shoes|Sweets
How many pennies in a pound|100|10|50|20
What is half of ten|5|2|4|6
What is double four|8|6|10|44
What do you breathe with|Lungs|Knees|Ears|Elbows
What shape is a ball|Sphere|Cube|Cone|Pyramid
Which animal sleeps upside down|Bat|Dog|Horse|Rabbit
Where did Humpty Dumpty sit|On a wall|On a chair|On a horse|On a hill
How many colours in a rainbow|7|5|10|12
Which one is a reptile|Snake|Frog|Dog|Robin
What does a clock tell you|The time|The weather|Your height|The way home
Which one is the fastest|Cheetah|Snail|Tortoise|Sheep
How many minutes in an hour|60|30|100|24`),
  kids: read(`
What is the capital of France|Paris|Rome|Madrid|Berlin
What is the capital of Scotland|Edinburgh|Glasgow|Aberdeen|Dundee
What is the capital of Wales|Cardiff|Swansea|Newport|Bangor
What is the capital of Italy|Rome|Milan|Venice|Naples
Which planet is the biggest|Jupiter|Saturn|Earth|Mars
Which planet is closest to the Sun|Mercury|Venus|Earth|Mars
Which is the biggest ocean|Pacific|Atlantic|Indian|Arctic
How many continents are there|7|5|9|12
Which gas do we need to breathe|Oxygen|Helium|Hydrogen|Neon
How many sides has a hexagon|6|5|8|7
How many sides has an octagon|8|6|7|10
How many degrees in a right angle|90|45|180|60
What is the fastest land animal|Cheetah|Lion|Horse|Greyhound
What is the biggest animal ever|Blue whale|Elephant|Giant squid|Whale shark
What pulls things to the ground|Gravity|Magnetism|Friction|Electricity
Which king had six wives|Henry the Eighth|Charles the First|King John|Richard the Third
When was the Battle of Hastings|1066|1666|1966|1215
When was the Great Fire of London|1666|1066|1812|1945
Who wrote Charlie and the Chocolate Factory|Roald Dahl|Jacqueline Wilson|David Walliams|Enid Blyton
Which river runs through London|Thames|Severn|Mersey|Tyne
Where are the pyramids of Giza|Egypt|Greece|Mexico|India
What is a quarter of 100|25|20|40|50
What do we call animals that only eat plants|Herbivores|Carnivores|Omnivores|Predators
What does your heart pump|Blood|Air|Water|Food
How many players has a football team on the pitch|11|10|9|15
How many strings has a violin|4|6|5|8
What is the highest mountain on Earth|Everest|Snowdon|Ben Nevis|Kilimanjaro
What is the longest river in Britain|Severn|Thames|Trent|Tyne
What is the past tense of run|Ran|Runned|Running|Runs
What is more than one mouse|Mice|Mouses|Meese|Mousies
What do we call a describing word|Adjective|Verb|Noun|Pronoun
What language did the Romans speak|Latin|Spanish|French|English
What is the Roman number X|10|5|50|100
What do magnets pull|Iron|Wood|Plastic|Glass
At how many degrees Celsius does water boil|100|50|75|150
What is a baby kangaroo|Joey|Cub|Kitten|Foal
How many legs has a lobster|10|6|8|4
Who invaded Britain in longships|Vikings|Romans|Egyptians|Aztecs
How many years in a century|100|10|50|1000
Which one is a mammal|Dolphin|Shark|Penguin|Crocodile`),
  teens: read(`
What is the chemical symbol for gold|Au|Ag|Go|Gd
What is the chemical symbol for sodium|Na|So|S|Sd
Which part of a cell releases energy|Mitochondria|Nucleus|Cell wall|Vacuole
How many bones has an adult human|206|186|226|306
What is the capital of Australia|Canberra|Sydney|Melbourne|Perth
What is the capital of Canada|Ottawa|Toronto|Montreal|Vancouver
What is the capital of Japan|Tokyo|Kyoto|Osaka|Seoul
Who wrote Romeo and Juliet|William Shakespeare|Charles Dickens|Jane Austen|John Milton
When did the Second World War start|1939|1914|1945|1929
When did the First World War end|1918|1914|1945|1921
Which planet is the hottest|Venus|Mercury|Mars|Jupiter
What is the square root of 144|12|14|11|16
What is five cubed|125|25|75|15
How many degrees in a triangle|180|360|90|270
Which of these is a prime number|17|15|21|27
Which gas do plants take in to make food|Carbon dioxide|Helium|Nitrogen|Hydrogen
What is most of the air made of|Nitrogen|Oxygen|Carbon dioxide|Argon
What is force measured in|Newtons|Joules|Watts|Volts
What is resistance measured in|Ohms|Volts|Amps|Watts
What is the smallest country in the world|Vatican City|Monaco|Malta|San Marino
What is the biggest country by area|Russia|Canada|China|Brazil
Who painted the Mona Lisa|Leonardo da Vinci|Michelangelo|Vincent van Gogh|Raphael
Who wrote Frankenstein|Mary Shelley|Bram Stoker|Jane Austen|Emily Bronte
What money do they use in Japan|Yen|Won|Yuan|Rupee
What is the pH of pure water|7|1|4|14
What is the body’s biggest organ|Skin|Liver|Brain|Heart
When was Magna Carta sealed|1215|1066|1314|1415
Which rock forms from cooled magma|Igneous|Sedimentary|Metamorphic
What is as brave as a lion an example of|Simile|Metaphor|Alliteration|Rhyme
How do you say thank you in French|Merci|Gracias|Danke|Grazie
How do you say hello in Spanish|Hola|Bonjour|Ciao|Hallo
What is ten per cent of 250|25|2.5|50|10
Which particle has a negative charge|Electron|Proton|Neutron|Nucleus
Who was the first person on the Moon|Neil Armstrong|Buzz Aldrin|Yuri Gagarin|Tim Peake
How many keys has a full size piano|88|76|66|100
How many rings are on the Olympic flag|5|4|6|7
What is the longest side of a right angled triangle|Hypotenuse|Radius|Diameter|Base
Which country gave the USA the Statue of Liberty|France|Spain|Britain|Italy
What is the study of living things|Biology|Geology|Physics|Astronomy
Which blood vessels carry blood away from the heart|Arteries|Veins|Nerves|Tendons`),
  adult: read(`
What is the capital of New Zealand|Wellington|Auckland|Christchurch|Hamilton
What is the capital of Turkey|Ankara|Istanbul|Izmir|Antalya
What is the capital of Brazil|Brasilia|Rio de Janeiro|Sao Paulo|Salvador
What is the capital of Nigeria|Abuja|Lagos|Kano|Ibadan
What is the capital of Morocco|Rabat|Casablanca|Marrakesh|Fez
Who composed The Four Seasons|Vivaldi|Mozart|Bach|Handel
Who composed Messiah|Handel|Haydn|Vivaldi|Purcell
Who painted Guernica|Picasso|Dali|Miro|Goya
Who wrote Nineteen Eighty-Four|George Orwell|Aldous Huxley|H G Wells|Graham Greene
Who wrote Middlemarch|George Eliot|Jane Austen|Thomas Hardy|Emily Bronte
Which element has the symbol K|Potassium|Krypton|Phosphorus|Calcium
Which element has the symbol Pb|Lead|Tin|Iron|Platinum
When did the Berlin Wall fall|1989|1991|1987|1979
When did the Titanic sink|1912|1905|1918|1923
When was the Battle of Waterloo|1815|1805|1798|1832
What is hummus mostly made from|Chickpeas|Lentils|Butter beans|Peas
Which herb goes in a classic pesto|Basil|Parsley|Mint|Coriander
Which flower gives us saffron|Crocus|Rose|Tulip|Poppy
Which nut is in marzipan|Almond|Hazelnut|Cashew|Walnut
What is tequila made from|Agave|Barley|Potato|Sugar cane
How many squares on a chessboard|64|49|81|100
How many reds start a frame of snooker|15|12|10|21
How many miles in a marathon, to the nearest mile|26|24|28|30
Which river runs through Vienna and Budapest|Danube|Rhine|Elbe|Po
Where is Machu Picchu|Peru|Bolivia|Chile|Mexico
Where is Petra|Jordan|Egypt|Syria|Lebanon
Where is the body’s smallest bone|Ear|Hand|Foot|Nose
Which organ makes insulin|Pancreas|Liver|Kidney|Spleen
Who came up with general relativity|Albert Einstein|Isaac Newton|Niels Bohr|Stephen Hawking
Who discovered penicillin|Alexander Fleming|Louis Pasteur|Edward Jenner|Joseph Lister
Who engineered the Great Western Railway|Brunel|Stephenson|Telford|Watt
Which play has Shylock in it|The Merchant of Venice|Othello|Twelfth Night|The Tempest
Which play has Banquo in it|Macbeth|Hamlet|King Lear|Othello
What is a group of crows called|A murder|A parliament|A gaggle|A pride
What does carpe diem mean|Seize the day|Time flies|Buyer beware|I think
What money do they use in Switzerland|Franc|Euro|Krone|Mark
Which tennis Grand Slam is on grass|Wimbledon|French Open|US Open|Australian Open
How many strings has a standard guitar|6|4|5|8
Which sea is between Italy and Croatia|Adriatic|Aegean|Baltic|Black Sea
Which country has the most people in South America|Brazil|Argentina|Colombia|Peru`),
};
