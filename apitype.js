/**
 * ============================================================================
 * COMPREHENSIVE API TYPES DEMONSTRATION FILE
 * ============================================================================
 * Runtime: Node.js (v18+ recommended)
 * Environment: ES Modules ("type": "module" in package.json)
 * Required Packages: 
 *   npm install express graphql graphql-http ws @grpc/grpc-js @grpc/proto-loader soap
 * ============================================================================
 */

// Import Express web framework for building HTTP servers
import express from 'express';

// Import GraphQL schema builder for creating query language structures
import { buildSchema } from 'graphql';

// Import GraphQL handler for Express to process GraphQL requests
import { createHandler } from 'graphql-http/lib/use/express';

// Import WebSocket server for real-time two-way communication
import { WebSocketServer } from 'ws';

// Import gRPC framework for high-performance binary protocol communication
import grpc from '@grpc/grpc-js';

// Import tool to load and parse Protocol Buffer schema files
import protoLoader from '@grpc/proto-loader';

// Import SOAP protocol handler for XML-based web services
import soap from 'soap';

// Import Node.js HTTP module for creating raw HTTP servers
import http from 'http';

// Create an Express application instance for handling web requests
const app = express();
// Configure Express to automatically parse JSON data from request bodies
app.use(express.json());


// ============================================================================
// 1. REST API - SIMPLE EXPLANATION
// ============================================================================
// REST (Representational State Transfer) is the most common way to build APIs.
// It uses simple HTTP methods (GET, POST, PUT, DELETE) to perform actions on data.
// Think of it like sending a letter to a postal service: you send a request, 
// the server processes it, and sends back a response. It's simple and works well
// for most web applications. Each URL represents a resource (like /api/users/42),
// and HTTP methods tell the server what to do with that resource.

// --- REQUEST (Client side using Fetch) ---
async function demoRestRequest() {
    // Make an asynchronous HTTP GET request to fetch a specific user's data
    const response = await fetch('http://localhost:3000/api/users/42', {
        // Specify GET method to retrieve data (not modify it)
        method: 'GET',
        // Include authentication token and declare JSON format for both request and response
        headers: { 'Authorization': 'Bearer token_abc123', 'Content-Type': 'application/json' }
    });
    // Parse the response body from text format into a JavaScript object
    const data = await response.json();
    // Display the received data in the console
    console.log("REST Response:", data);
}

// --- RESPONSE (Server side using Express.js) ---
// Define a route that listens for GET requests to /api/users/:id (e.g., /api/users/42)
app.get('/api/users/:id', async (req, res) => {
    // Extract the user ID from the URL path (e.g., 42 from /api/users/42)
    const userId = req.params.id;
    // Send an HTTP 200 (OK) status with a JSON response object containing user data
    res.status(200).json({
        // Flag indicating the request was successful
        success: true,
        // The actual data being returned to the client
        data: { id: userId, name: "Ezedin", role: "Lead Software Developer" }
    });
});



// ============================================================================
// 2. GRAPHQL API - SIMPLE EXPLANATION
// ============================================================================
// GraphQL is a query language that lets clients ask for exactly the data they need.
// Instead of fixed endpoints like REST, GraphQL has one endpoint where you write
// a "query" describing what data you want. It's like a smart database query but
// over the internet. The server returns only the fields you asked for, no more, 
// no less. This makes it very efficient and flexible for mobile apps where bandwidth matters.

// --- REQUEST (Client Query Example Payload) ---
// Define a GraphQL query that requests specific user information (name and email)
const graphqlQueryString = `
  query GetUserProfile {
    user(id: "42") {
      name
      email
    }
  }
`;

// --- RESPONSE (Server Resolver using Express & GraphQL) ---
// Create a GraphQL schema that defines the structure of data available to clients
const schema = buildSchema(`
  type User { name: String, email: String, role: String }
  type Query { user(id: String): User }
`);

// Define the resolver functions that execute when a client requests specific fields
const rootValue = {
  // This function runs when someone queries the 'user' field
  user: ({ id }) => {
    // Look up and return user data for the requested ID
    return { id, name: "Ezedin", email: "ezedin@example.com", role: "Developer" };
  }
};

// Connect the GraphQL handler to the /graphql endpoint so clients can send queries
app.all('/graphql', createHandler({ schema, rootValue }));



// ============================================================================
// 3. WEBSOCKET API - SIMPLE EXPLANATION
// ============================================================================
// WebSocket is a way to have a continuous, two-way conversation with the server.
// Unlike REST or GraphQL where you ask a question and wait for an answer, WebSocket 
// keeps a connection open. Both client and server can send messages anytime without
// waiting. It's perfect for real-time apps like chat, live notifications, or online games
// where you need instant communication both ways.

// --- RESPONSE / SERVER (Using 'ws' library) ---
// Create a WebSocket server that listens for incoming connections on port 8080
const wss = new WebSocketServer({ port: 8080 });

// Set up a handler that runs whenever a new client connects to the WebSocket
wss.on('connection', (ws) => {
    // Register a listener for incoming messages from this connected client
    ws.on('message', (message) => {
        // Parse the incoming JSON message into a JavaScript object
        const parsed = JSON.parse(message);
        // Send an acknowledgment message back to the client immediately
        ws.send(JSON.stringify({ status: "acknowledged", action: parsed.action, timestamp: Date.now() }));
    });
});

// --- REQUEST / CLIENT (Browser or Node client example) ---
function demoWebSocketClient() {
    // Establish a persistent, open connection with the WebSocket server
    const socket = new WebSocket('ws://localhost:8080');
    // When the connection successfully opens, send an initial message
    socket.onopen = () => {
        // Send a subscription request to receive updates on the "metrics" channel
        socket.send(JSON.stringify({ action: "subscribe", channel: "metrics" }));
    };
    // Set up a listener for any messages pushed by the server
    socket.onmessage = (event) => {
        // Parse and display messages received from the server in real-time
        console.log("WebSocket Received:", JSON.parse(event.data));
    };
}



// ============================================================================
// 4. WEBHOOK API - SIMPLE EXPLANATION
// ============================================================================
// A Webhook is when a server automatically sends data to you when something happens.
// Instead of you constantly asking "did anything happen?", the server notifies you
// when an event occurs. Think of it like a doorbell: you don't check the door constantly,
// but someone rings the bell when they arrive. Webhooks are great for notifications,
// payment confirmations, or any event-driven system. The external service pushes data
// to your endpoint when an event occurs.

// --- RESPONSE (Client-Side Consumer Handler) ---
// Create a public endpoint that listens for incoming webhook notifications from external services
app.post('/webhook/listener', (req, res) => {
    // Extract the event type and associated data from the webhook payload
    const { event, data } = req.body;
    // Log the incoming event for debugging and monitoring
    console.log(`Processing event type [${event}] for user:`, data?.userId);
    // Respond immediately with HTTP 200 to confirm successful receipt of the webhook
    res.status(200).send("Webhook received and queued successfully.");
});

// --- REQUEST (External Server-to-Server Sender) ---
async function demoWebhookDispatch() {
    // Send an HTTP POST request with event data to a webhook listener URL
    await fetch('http://localhost:3000/webhook/listener', {
        // Use POST method to send data to the webhook endpoint
        method: 'POST',
        // Include security signature in header and declare JSON format
        headers: { 'Content-Type': 'application/json', 'X-Signature': 'sha256=abcdef...' },
        // Send the event data (e.g., payment confirmation) in the request body
        body: JSON.stringify({ event: "payment.successful", data: { userId: "42", amount: 150.00 } })
    });
}



// ============================================================================
// 5. gRPC API - SIMPLE EXPLANATION
// ============================================================================
// gRPC (Google Remote Procedure Call) is a high-speed, modern API framework.
// It uses binary format (Protocol Buffers) instead of JSON, making it much faster.
// gRPC is great when you need extreme performance, like in microservices that talk
// to each other frequently. It's more complex than REST but much more efficient.
// It supports real-time two-way streaming like WebSockets but with better performance.

/*
  // --- REQUEST (Protobuf Schema Definition - save as user.proto) ---
  syntax = "proto3";
  package userpackage;

  service UserService {
    rpc GetUser (UserRequest) returns (UserResponse);
  }

  message UserRequest {
    string user_id = 1;
  }

  message UserResponse {
    string name = 1;
    string role = 2;
  }
*/

// --- RESPONSE (Server gRPC Implementation using @grpc/grpc-js) ---
function setupGrpcServer() {
    try {
        // Load and parse the Protocol Buffer schema file (defines the API structure)
        const packageDefinition = protoLoader.loadSync('user.proto', {
            // Options to ensure proper type handling when loading the proto file
            keepCase: true, longs: String, enums: String, defaults: true, oneofs: true
        });
        // Convert the loaded protocol definition into a usable descriptor object
        const protoDescriptor = grpc.loadPackageDefinition(packageDefinition);
        // Create a new gRPC server instance
        const server = new grpc.Server();
        
        // Register the service handler that implements the methods defined in the proto file
        server.addService(protoDescriptor.userpackage.UserService.service, {
            // Define the GetUser method handler
            GetUser: (call, callback) => {
                // Extract the user ID from the incoming request
                const requestedId = call.request.user_id;
                // Return the user data (null for error, response object for success)
                callback(null, { name: "Ezedin", role: "Developer" });
            }
        });
        
        // Start the gRPC server and bind it to a network address and port
        server.bindAsync('0.0.0.0:50051', grpc.ServerCredentials.createInsecure(), () => {
            console.log("gRPC Server running on port 50051");
        });
    } catch (e) {
        // Handle the case where the proto file doesn't exist (safe for demo purposes)
        console.log("gRPC proto file missing for local execution check (skipped safely).");
    }
}
// Initialize the gRPC server
setupGrpcServer();



// ============================================================================
// 6. SOAP API - SIMPLE EXPLANATION
// ============================================================================
// SOAP (Simple Object Access Protocol) is an older XML-based API standard.
// It's more formal and structured than REST, using XML for both requests and responses.
// SOAP APIs include a WSDL file that describes all available services and methods.
// It's mostly used in enterprise systems and legacy applications. While more complex
// than REST, SOAP provides strong type safety and formal contracts between client and server.

// Create an HTTP server to handle SOAP requests
const soapServerHttp = http.createServer((req, res) => {
    // Send a 404 error if someone tries to access the root path
    res.end("404: Not Found: SOAP service runs on specific path");
});

// --- RESPONSE (Server-side SOAP Handling using 'soap' package) ---
// Define the service methods that will be exposed to SOAP clients
const soapServiceConfig = {
    // The service name that clients will reference
    UserService: {
        // The port (endpoint) where the service is exposed
        Port: {
            // Define the GetUser method
            GetUser: function(args) {
                // Extract the userId from the incoming SOAP request
                const id = args.userId;
                // Return a JavaScript object that will be automatically converted to XML
                return { result: "Success", userName: "Ezedin", id: id };
            }
        }
    }
};

// Define the WSDL (Web Services Description Language) - an XML file describing the API
const xmlWsdlConfig = `
<definitions name="UserService"
     targetNamespace="http://service.example.com/"
     xmlns="http://schemas.xmlsoap.org/wsdl/"
     xmlns:tns="http://service.example.com/"
     xmlns:xsd="http://www.w3.org/2001/XMLSchema">
  <!-- Define data types section -->
  <types/>
  <!-- Define the structure of GetUser request (it expects userId parameter) -->
  <message name="GetUserRequest"><part name="userId" type="xsd:string"/></message>
  <!-- Define the structure of GetUser response (returns result and userName) -->
  <message name="GetUserResponse"><part name="result" type="xsd:string"/><part name="userName" type="xsd:string"/></message>
  <!-- Define the abstract service interface -->
  <portType name="UserServicePortType">
    <!-- Define the GetUser operation -->
    <operation name="GetUser">
      <!-- Describe input message format -->
      <input message="tns:GetUserRequest"/>
      <!-- Describe output message format -->
      <output message="tns:GetUserResponse"/>
    </operation>
  </portType>
  <!-- Define how the service is bound to a transport protocol -->
  <binding name="UserServiceBinding" type="tns:UserServicePortType">
    <!-- Use RPC-style SOAP with HTTP transport -->
    <soap:binding style="rpc" transport="http://schemas.xmlsoap.org/soap/http"/>
  </binding>
  <!-- Define where clients can access the service -->
  <service name="UserService">
    <!-- Define the port (endpoint) where the service is located -->
    <port name="UserServicePort" binding="tns:UserServiceBinding">
      <!-- The actual URL where the SOAP service is hosted -->
      <soap:address location="http://localhost:3000/soap"/>
    </port>
  </service>
</definitions>
`;



// ============================================================================
// BROWSER-SPECIFIC APIS (Reference Examples)
// ============================================================================

function browserApisReference() {
    // 1. Geolocation API: Get the user's location using GPS or network triangulation
    // Check if geolocation is available in the browser
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
        // Request the user's current position (requires permission)
        navigator.geolocation.getCurrentPosition((position) => {
            // Extract and display the latitude and longitude coordinates
            console.log("Coords:", position.coords.latitude, position.coords.longitude);
        });
    }

    // 2. Notifications API: Show desktop notifications to the user
    // Check if the browser supports notifications
    if (typeof window !== 'undefined' && 'Notification' in window) {
        // Request permission from the user to show notifications
        Notification.requestPermission().then((permission) => {
            // If the user granted permission, create and display a notification
            if (permission === "granted") {
                new Notification("Title", { body: "Notification message body" });
            }
        });
    }

    // 3. IndexedDB API: Store large amounts of data locally in the browser
    // Check if IndexedDB is available
    if (typeof indexedDB !== 'undefined') {
        // Open or create a local database named "AppDatabase"
        const request = indexedDB.open("AppDatabase", 1);
        // This event fires when the database needs to be initialized (first time only)
        request.onupgradeneeded = (event) => {
            // Get the database instance
            const db = event.target.result;
            // Check if the "users" table already exists
            if (!db.objectStoreNames.contains("users")) {
                // Create a new table named "users" with auto-incrementing IDs
                db.createObjectStore("users", { keyPath: "id", autoIncrement: true });
            }
        };
    }
}


// ============================================================================
// SERVER STARTUP AND INITIALIZATION
// ============================================================================

// Start the Express server and listen for incoming HTTP requests on port 3000
app.listen(3000, () => {
    console.log("Main server framework running on port 3000");
    
    // After the main server starts, configure and start the SOAP service
    soap.listen(soapServerHttp, '/soap', soapServiceConfig, xmlWsdlConfig, () => {
        console.log("SOAP service initialized at /soap");
    });
});