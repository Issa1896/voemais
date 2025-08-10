from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime, date
import os
import asyncio
from amadeus import Client, ResponseError
import logging

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="AeroSearch Flight Booking API")

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "*").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize Amadeus client
amadeus = Client(
    client_id=os.getenv('AMADEUS_CLIENT_ID'),
    client_secret=os.getenv('AMADEUS_CLIENT_SECRET'),
    hostname=os.getenv('AMADEUS_HOSTNAME', 'test')
)

# Pydantic models
class FlightSearchRequest(BaseModel):
    origin: str = Field(..., min_length=3, max_length=3, description="IATA airport code")
    destination: str = Field(..., min_length=3, max_length=3, description="IATA airport code")
    departure_date: date = Field(..., description="Departure date (YYYY-MM-DD)")
    return_date: Optional[date] = Field(None, description="Return date for round trip")
    adults: int = Field(1, ge=1, le=9, description="Number of adult passengers")
    children: Optional[int] = Field(0, ge=0, le=9, description="Number of child passengers")
    infants: Optional[int] = Field(0, ge=0, le=9, description="Number of infant passengers")
    travel_class: str = Field("ECONOMY", description="Cabin class")
    max_results: Optional[int] = Field(50, ge=1, le=250, description="Maximum results")

class FavoriteFlightRequest(BaseModel):
    flight_id: str
    origin: str
    destination: str
    departure_time: str
    arrival_time: str
    airline: str
    price: float
    currency: str
    duration: str

# In-memory storage for favorites (in production, use database)
favorites_storage = []

@app.get("/")
async def root():
    return {"message": "AeroSearch Flight Booking API is running", "status": "healthy"}

@app.get("/api/health")
async def health_check():
    return {
        "status": "healthy", 
        "environment": os.getenv('AMADEUS_HOSTNAME', 'test'),
        "timestamp": datetime.utcnow().isoformat()
    }

@app.post("/api/flights/search")
async def search_flights(search_request: FlightSearchRequest):
    """
    Search for flights using Amadeus API
    """
    try:
        # Validate airport codes
        origin = search_request.origin.upper()
        destination = search_request.destination.upper()
        
        if not origin.isalpha() or len(origin) != 3:
            raise HTTPException(status_code=400, detail="Invalid origin airport code")
        if not destination.isalpha() or len(destination) != 3:
            raise HTTPException(status_code=400, detail="Invalid destination airport code")
        
        # Check if departure date is in the future
        if search_request.departure_date < date.today():
            raise HTTPException(status_code=400, detail="Departure date cannot be in the past")
        
        # Prepare search parameters
        search_params = {
            'originLocationCode': origin,
            'destinationLocationCode': destination,
            'departureDate': search_request.departure_date.isoformat(),
            'adults': search_request.adults,
            'max': search_request.max_results
        }
        
        if search_request.return_date:
            if search_request.return_date < search_request.departure_date:
                raise HTTPException(status_code=400, detail="Return date must be after departure date")
            search_params['returnDate'] = search_request.return_date.isoformat()
        
        if search_request.children:
            search_params['children'] = search_request.children
        
        if search_request.infants:
            search_params['infants'] = search_request.infants
        
        if search_request.travel_class != "ECONOMY":
            search_params['travelClass'] = search_request.travel_class
        
        logger.info(f"Searching flights with params: {search_params}")
        
        # Search flights using Amadeus API
        response = amadeus.shopping.flight_offers_search.get(**search_params)
        
        if not response.data:
            return {
                'flights': [],
                'total_results': 0,
                'message': 'No flights found for the specified criteria'
            }
        
        # Format results for frontend
        formatted_flights = []
        for offer in response.data:
            try:
                # Extract flight information
                flight_data = {
                    'id': offer['id'],
                    'price': {
                        'currency': offer['price']['currency'],
                        'total': float(offer['price']['total']),
                        'base': float(offer['price'].get('base', 0)),
                        'grandTotal': float(offer['price']['grandTotal'])
                    },
                    'itineraries': []
                }
                
                # Process itineraries
                for itinerary in offer.get('itineraries', []):
                    formatted_itinerary = {
                        'duration': itinerary.get('duration'),
                        'segments': []
                    }
                    
                    for segment in itinerary.get('segments', []):
                        formatted_segment = {
                            'departure': {
                                'iataCode': segment['departure']['iataCode'],
                                'terminal': segment['departure'].get('terminal'),
                                'at': segment['departure']['at']
                            },
                            'arrival': {
                                'iataCode': segment['arrival']['iataCode'],
                                'terminal': segment['arrival'].get('terminal'),
                                'at': segment['arrival']['at']
                            },
                            'carrierCode': segment['carrierCode'],
                            'number': segment['number'],
                            'aircraft': segment.get('aircraft', {}),
                            'duration': segment.get('duration'),
                            'numberOfStops': segment.get('numberOfStops', 0)
                        }
                        formatted_itinerary['segments'].append(formatted_segment)
                    
                    flight_data['itineraries'].append(formatted_itinerary)
                
                formatted_flights.append(flight_data)
                
            except KeyError as e:
                logger.error(f"Error processing flight offer {offer.get('id', 'unknown')}: missing key {e}")
                continue
        
        logger.info(f"Flight search successful, returning {len(formatted_flights)} offers")
        
        return {
            'flights': formatted_flights,
            'total_results': len(formatted_flights),
            'dictionaries': getattr(response, 'dictionaries', {}),
            'search_params': search_params
        }
        
    except ResponseError as error:
        logger.error(f"Amadeus API error: {error}")
        status_code = getattr(error.response, 'status_code', 500)
        
        if status_code == 400:
            raise HTTPException(status_code=400, detail="Invalid search parameters")
        elif status_code == 401:
            raise HTTPException(status_code=500, detail="API authentication error")
        elif status_code == 429:
            raise HTTPException(status_code=429, detail="Rate limit exceeded. Please try again later.")
        else:
            raise HTTPException(status_code=500, detail="Flight search service unavailable")
    
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unexpected error in flight search: {str(e)}")
        raise HTTPException(status_code=500, detail="An unexpected error occurred")

@app.get("/api/airports/search")
async def search_airports(keyword: str = Query(..., min_length=2, description="Search keyword")):
    """
    Search airports by keyword using Amadeus API
    """
    try:
        response = amadeus.reference_data.locations.get(
            keyword=keyword,
            subType='AIRPORT,CITY'
        )
        
        airports = []
        for location in response.data:
            airports.append({
                'iataCode': location['iataCode'],
                'name': location['name'],
                'cityName': location.get('address', {}).get('cityName', ''),
                'countryName': location.get('address', {}).get('countryName', ''),
                'subType': location['subType']
            })
        
        return {'airports': airports}
        
    except ResponseError as error:
        logger.error(f"Airport search error: {error}")
        return {'airports': []}
    except Exception as e:
        logger.error(f"Unexpected error in airport search: {str(e)}")
        return {'airports': []}

@app.post("/api/flights/favorite")
async def add_favorite_flight(favorite: FavoriteFlightRequest):
    """
    Add a flight to favorites
    """
    try:
        favorite_data = {
            'id': len(favorites_storage) + 1,
            'flight_id': favorite.flight_id,
            'origin': favorite.origin,
            'destination': favorite.destination,
            'departure_time': favorite.departure_time,
            'arrival_time': favorite.arrival_time,
            'airline': favorite.airline,
            'price': favorite.price,
            'currency': favorite.currency,
            'duration': favorite.duration,
            'saved_at': datetime.utcnow().isoformat()
        }
        
        favorites_storage.append(favorite_data)
        
        return {
            'message': 'Flight added to favorites successfully',
            'favorite': favorite_data
        }
        
    except Exception as e:
        logger.error(f"Error adding favorite: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to add flight to favorites")

@app.get("/api/flights/favorites")
async def get_favorites():
    """
    Get all favorite flights
    """
    return {'favorites': favorites_storage}

@app.delete("/api/flights/favorite/{favorite_id}")
async def remove_favorite(favorite_id: int):
    """
    Remove a flight from favorites
    """
    try:
        for i, favorite in enumerate(favorites_storage):
            if favorite['id'] == favorite_id:
                removed = favorites_storage.pop(i)
                return {
                    'message': 'Flight removed from favorites successfully',
                    'removed_favorite': removed
                }
        
        raise HTTPException(status_code=404, detail="Favorite flight not found")
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error removing favorite: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to remove flight from favorites")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)