import airism from './product-images/airism.jpg'
import blackZip from './product-images/black-zip.jpg'
import blueKnitPolo from './product-images/blue-knit-polo.jpg'
import brownTrousers from './product-images/brown-trousers.jpg'
import brownZip from './product-images/brown-zip.jpg'
import ezyJeans from './product-images/ezy-jeans.jpg'
import khakiZip from './product-images/khaki-zip.jpg'
import oliveOvershirt from './product-images/olive-overshirt.jpg'
import stripePoplin from './product-images/stripe-poplin.jpg'
import stripeRayon from './product-images/stripe-rayon.jpg'
import wideStraight from './product-images/wide-straight.jpg'

export const retailers = [
  { name: 'H&M India', domain: 'www2.hm.com/en_in' },
  { name: '5feet11', domain: '5feet11.com' },
  { name: 'Bonkers Corner', domain: 'bonkerscorner.com' },
  { name: 'Uniqlo', domain: 'uniqlo.com/in/en' },
  { name: 'Snitch', domain: 'snitch.com' },
  { name: 'Libas', domain: 'libas.in' },
  { name: 'House of Chikankari', domain: 'houseofchikankari.in' },
]

// Listed prices are catalog snapshots in INR. Omit a price when the listing did not provide one.
export const catalog = [
  {
    name: 'Dark Brown Cropped Zip-Up Hoodie',
    brand: '5feet11',
    category: 'Hoodies',
    description: 'A heavyweight fleece zip-up with dropped shoulders and a boxy, cropped fit.',
    price: 2499,
    image: brownZip,
    ratio: '3 / 4',
    url: 'https://www.5feet11.com/products/dark-brown-cropped-zip-up-hoodie',
  },
  {
    name: 'Olive Cotton Textured Overshirt',
    brand: 'Snitch',
    category: 'Shirts',
    description: 'A waffle-textured cotton overshirt with a spread collar.',
    price: 1699,
    image: oliveOvershirt,
    ratio: '2 / 3',
    url: 'https://www.snitch.com/men-overshirt/regular-fit-textured-100-cotton-overshirt-4os018-03/9243483635874/buy',
  },
  {
    name: 'Wide Straight Jeans',
    brand: 'Uniqlo',
    category: 'Bottoms',
    description: 'Light gray cotton denim with a roomy, straight leg.',
    keywords: 'grey light gray denim pants trousers',
    image: wideStraight,
    ratio: '4 / 5',
    url: 'https://www.uniqlo.com/in/en/products/E470542-000/02',
  },
  {
    name: 'Multicolor Striped Shirt',
    brand: '5feet11',
    category: 'Shirts',
    description: 'A relaxed-fit rayon shirt with short sleeves and a Cuban collar.',
    price: 499,
    image: stripeRayon,
    ratio: '1 / 1',
    url: 'https://www.5feet11.com/products/multicolor-striped-shirt',
  },
  {
    name: 'Blue Cotton Flat Knit Polo',
    brand: 'Snitch',
    category: 'Tees & polos',
    description: 'A textured cotton knit polo with white tipping at the sleeves.',
    price: 1699,
    image: blueKnitPolo,
    ratio: '3 / 4',
    url: 'https://www.snitch.com/men-t-shirts/regular-fit-100-cotton-textured-polo-t-shirt-4pl078-02/9224472494242/buy',
  },
  {
    name: 'Black Cropped Zip-Up Hoodie',
    brand: '5feet11',
    category: 'Hoodies',
    description: 'A cropped fleece hoodie with a two-way zip and kangaroo pockets.',
    price: 2499,
    image: blackZip,
    ratio: '1 / 1',
    url: 'https://www.5feet11.com/products/black-cropped-zip-up-hoodie',
  },
  {
    name: 'AIRism Cotton Long-Sleeve Tee',
    brand: 'Uniqlo',
    category: 'Tees & polos',
    description: 'A long-sleeve AIRism cotton T-shirt with a crew neck.',
    keywords: 'tshirt crewneck',
    image: airism,
    ratio: '4 / 5',
    url: 'https://www.uniqlo.com/in/en/products/E465193-000/01?colorDisplayCode=06',
  },
  {
    name: 'Brown Straight Fit Trousers',
    brand: '5feet11',
    category: 'Bottoms',
    description: 'Brown trousers cut with a straight leg.',
    keywords: 'pants',
    price: 2299,
    image: brownTrousers,
    ratio: '2 / 3',
    url: 'https://www.5feet11.com/products/brown-straight-fit-trousers',
  },
  {
    name: 'Multicolor Striped Poplin Shirt',
    brand: '5feet11',
    category: 'Shirts',
    description: 'A striped poplin shirt with a button front.',
    price: 1499,
    image: stripePoplin,
    ratio: '3 / 4',
    url: 'https://www.5feet11.com/products/multicolor-striped-poplin-shirt',
  },
  {
    name: 'Ezy Wide Jeans',
    brand: 'Uniqlo',
    category: 'Bottoms',
    description: 'A wide-leg denim option with a relaxed, straight silhouette.',
    keywords: 'grey gray denim pants trousers',
    image: ezyJeans,
    ratio: '2 / 3',
    url: 'https://www.uniqlo.com/in/en/products/E493769-000/00?colorDisplayCode=08',
  },
  {
    name: 'Khaki Cropped Zip-Up Hoodie',
    brand: '5feet11',
    category: 'Hoodies',
    description: 'A khaki zip-up with brushed fleece inside and a relaxed, cropped shape.',
    price: 2499,
    image: khakiZip,
    ratio: '4 / 5',
    url: 'https://www.5feet11.com/products/khaki-cropped-zip-up-hoodie',
  },
]
