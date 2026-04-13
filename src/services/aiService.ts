import { GoogleGenAI } from '@google/genai';

// Initialize the Gemini API client
// The API key is automatically injected by AI Studio via Vite's define config
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function generateSalesInsights(orders: any[]) {
  try {
    // Summarize data to avoid huge payloads and token limits
    const recentOrders = orders.slice(0, 150).map(o => ({
      date: o.createdAt,
      total: o.totalAmount,
      items: o.items.map((i: any) => ({ name: i.name, qty: i.quantity, price: i.price }))
    }));

    const prompt = `
    You are an expert AI business analyst for a canteen.
    Analyze the following recent sales data (up to the last 150 orders).
    
    Recent Orders Data:
    ${JSON.stringify(recentOrders)}
    
    Based on this data, provide:
    1. **Sales Insights**: What are the purchasing trends? What specific items or categories are performing best? Are there peak times or patterns?
    2. **Demand Prediction**: Based on these patterns, what items should the canteen prepare more of for the upcoming week? 
    3. **Revenue Optimization**: One or two actionable suggestions to increase revenue (e.g., combo meals based on items frequently bought together).
    
    Format the response in clean, readable Markdown with clear headings (###) and bullet points. Keep it concise, professional, and highly actionable. Do not include JSON in your output.
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });

    return response.text;
  } catch (error) {
    console.error("Error generating insights:", error);
    throw new Error("Failed to generate AI insights.");
  }
}

export async function generateInventoryAlerts(menuItems: any[], recentOrders: any[]) {
  try {
    const orderSummary = recentOrders.map(o => ({
      date: o.createdAt,
      items: o.items.map((i: any) => ({ name: i.name, qty: i.quantity }))
    }));

    const inventory = menuItems.map(m => ({
      name: m.name,
      stock: m.stockQuantity,
      category: m.category,
      isAvailable: m.isAvailable
    }));

    const prompt = `
    You are an expert AI inventory manager for a canteen.
    Analyze the current inventory levels and recent sales velocity to provide restocking advice.
    
    Current Inventory:
    ${JSON.stringify(inventory)}
    
    Recent Orders (for calculating sales velocity):
    ${JSON.stringify(orderSummary)}
    
    Provide:
    1. **Critical Alerts**: Which items are at immediate risk of stocking out based on recent sales velocity? (Consider items with high demand but low stock).
    2. **Restock Suggestions**: Recommended specific restock quantities for the next 3-5 days to maintain healthy levels without overstocking.
    3. **Dead Stock Warning**: Identify items with high stock but zero or very low recent sales that might spoil or waste space.
    
    Format the response in clean, readable Markdown with clear headings (###) and bullet points. Keep it concise and actionable. Do not include JSON in your output.
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });

    return response.text;
  } catch (error) {
    console.error("Error generating inventory alerts:", error);
    throw new Error("Failed to generate AI inventory alerts.");
  }
}
