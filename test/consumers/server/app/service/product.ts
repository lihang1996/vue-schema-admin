import { Service } from '@lh199.123/vue-schema-admin/server'

interface Row {
  id: string
  price: number
}

export default class ProductService extends Service {
  private rows: Row[] = [{ id: 'P-1', price: 1200 }]

  list(): Row[] {
    return this.rows
  }

  create(input: { price: number }): Row {
    const row = { id: `P-${String(this.rows.length + 1)}`, price: input.price }
    this.rows.push(row)
    return row
  }
}
