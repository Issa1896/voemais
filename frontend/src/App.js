import React, { useState, useEffect } from 'react';
import axios from 'axios';
import './App.css';

const API_BASE_URL = process.env.REACT_APP_BACKEND_URL;

function App() {
  const [searchParams, setSearchParams] = useState({
    origin: '',
    destination: '',
    departure_date: '',
    return_date: '',
    adults: 1,
    children: 0,
    infants: 0,
    travel_class: 'ECONOMY'
  });
  
  const [flights, setFlights] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sortBy, setSortBy] = useState('price');
  const [filterClass, setFilterClass] = useState('');
  const [favorites, setFavorites] = useState([]);
  const [showFavorites, setShowFavorites] = useState(false);
  const [airportSuggestions, setAirportSuggestions] = useState({ origin: [], destination: [] });

  useEffect(() => {
    loadFavorites();
  }, []);

  const loadFavorites = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/api/flights/favorites`);
      setFavorites(response.data.favorites);
    } catch (error) {
      console.error('Error loading favorites:', error);
    }
  };

  const searchAirports = async (keyword, field) => {
    if (keyword.length < 2) return;
    
    try {
      const response = await axios.get(`${API_BASE_URL}/api/airports/search?keyword=${keyword}`);
      setAirportSuggestions(prev => ({
        ...prev,
        [field]: response.data.airports
      }));
    } catch (error) {
      console.error('Error searching airports:', error);
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setSearchParams(prev => ({ ...prev, [name]: value }));

    if (name === 'origin' || name === 'destination') {
      searchAirports(value, name);
    }
  };

  const selectAirport = (airport, field) => {
    setSearchParams(prev => ({ ...prev, [field]: airport.iataCode }));
    setAirportSuggestions(prev => ({ ...prev, [field]: [] }));
  };

  const searchFlights = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await axios.post(`${API_BASE_URL}/api/flights/search`, searchParams);
      setFlights(response.data.flights);
      
      if (response.data.flights.length === 0) {
        setError('No flights found for your search criteria. Please try different dates or destinations.');
      }
    } catch (error) {
      console.error('Error searching flights:', error);
      setError(error.response?.data?.detail || 'An error occurred while searching for flights. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const addToFavorites = async (flight) => {
    try {
      const segment = flight.itineraries[0]?.segments[0];
      const lastSegment = flight.itineraries[0]?.segments[flight.itineraries[0].segments.length - 1];
      
      const favoriteData = {
        flight_id: flight.id,
        origin: segment?.departure.iataCode || '',
        destination: lastSegment?.arrival.iataCode || '',
        departure_time: segment?.departure.at || '',
        arrival_time: lastSegment?.arrival.at || '',
        airline: segment?.carrierCode || '',
        price: flight.price.grandTotal,
        currency: flight.price.currency,
        duration: flight.itineraries[0]?.duration || ''
      };

      await axios.post(`${API_BASE_URL}/api/flights/favorite`, favoriteData);
      loadFavorites();
      alert('Flight added to favorites!');
    } catch (error) {
      console.error('Error adding to favorites:', error);
      alert('Failed to add flight to favorites');
    }
  };

  const removeFromFavorites = async (favoriteId) => {
    try {
      await axios.delete(`${API_BASE_URL}/api/flights/favorite/${favoriteId}`);
      loadFavorites();
      alert('Flight removed from favorites!');
    } catch (error) {
      console.error('Error removing from favorites:', error);
      alert('Failed to remove flight from favorites');
    }
  };

  const formatDuration = (duration) => {
    if (!duration) return 'N/A';
    const match = duration.match(/PT(\d+H)?(\d+M)?/);
    if (!match) return duration;
    
    const hours = match[1] ? match[1].replace('H', 'h ') : '';
    const minutes = match[2] ? match[2].replace('M', 'm') : '';
    return hours + minutes;
  };

  const formatDateTime = (dateTime) => {
    if (!dateTime) return 'N/A';
    try {
      const date = new Date(dateTime);
      return date.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return dateTime;
    }
  };

  const sortFlights = (flights, sortBy) => {
    return [...flights].sort((a, b) => {
      switch (sortBy) {
        case 'price':
          return a.price.grandTotal - b.price.grandTotal;
        case 'duration':
          const aDuration = a.itineraries[0]?.duration || '';
          const bDuration = b.itineraries[0]?.duration || '';
          return aDuration.localeCompare(bDuration);
        case 'departure':
          const aDeparture = a.itineraries[0]?.segments[0]?.departure.at || '';
          const bDeparture = b.itineraries[0]?.segments[0]?.departure.at || '';
          return aDeparture.localeCompare(bDeparture);
        default:
          return 0;
      }
    });
  };

  const filteredFlights = sortFlights(flights, sortBy);

  return (
    <div className="app">
      {/* Header */}
      <header className="header">
        <div className="container">
          <div className="header-content">
            <h1 className="logo">✈️ AeroSearch</h1>
            <nav className="nav">
              <button 
                className={`nav-button ${!showFavorites ? 'active' : ''}`}
                onClick={() => setShowFavorites(false)}
              >
                Buscar Voos
              </button>
              <button 
                className={`nav-button ${showFavorites ? 'active' : ''}`}
                onClick={() => setShowFavorites(true)}
              >
                Favoritos ({favorites.length})
              </button>
            </nav>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="hero">
        <div className="hero-overlay">
          <div className="container">
            <div className="hero-content">
              <h2 className="hero-title">Encontre os melhores voos</h2>
              <p className="hero-subtitle">Compare preços e reserve com confiança</p>
            </div>
          </div>
        </div>
      </section>

      <main className="main">
        <div className="container">
          {!showFavorites ? (
            <>
              {/* Search Form */}
              <section className="search-section">
                <form onSubmit={searchFlights} className="search-form">
                  <div className="form-row">
                    <div className="form-group">
                      <label htmlFor="origin">Origem</label>
                      <div className="airport-input">
                        <input
                          type="text"
                          id="origin"
                          name="origin"
                          value={searchParams.origin}
                          onChange={handleInputChange}
                          placeholder="Ex: GRU, JFK"
                          required
                        />
                        {airportSuggestions.origin.length > 0 && (
                          <div className="airport-suggestions">
                            {airportSuggestions.origin.map(airport => (
                              <button
                                key={airport.iataCode}
                                type="button"
                                className="airport-suggestion"
                                onClick={() => selectAirport(airport, 'origin')}
                              >
                                <strong>{airport.iataCode}</strong> - {airport.name}
                                <br />
                                <small>{airport.cityName}, {airport.countryName}</small>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="form-group">
                      <label htmlFor="destination">Destino</label>
                      <div className="airport-input">
                        <input
                          type="text"
                          id="destination"
                          name="destination"
                          value={searchParams.destination}
                          onChange={handleInputChange}
                          placeholder="Ex: GRU, JFK"
                          required
                        />
                        {airportSuggestions.destination.length > 0 && (
                          <div className="airport-suggestions">
                            {airportSuggestions.destination.map(airport => (
                              <button
                                key={airport.iataCode}
                                type="button"
                                className="airport-suggestion"
                                onClick={() => selectAirport(airport, 'destination')}
                              >
                                <strong>{airport.iataCode}</strong> - {airport.name}
                                <br />
                                <small>{airport.cityName}, {airport.countryName}</small>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="form-group">
                      <label htmlFor="departure_date">Data de Partida</label>
                      <input
                        type="date"
                        id="departure_date"
                        name="departure_date"
                        value={searchParams.departure_date}
                        onChange={handleInputChange}
                        min={new Date().toISOString().split('T')[0]}
                        required
                      />
                    </div>

                    <div className="form-group">
                      <label htmlFor="return_date">Data de Volta (opcional)</label>
                      <input
                        type="date"
                        id="return_date"
                        name="return_date"
                        value={searchParams.return_date}
                        onChange={handleInputChange}
                        min={searchParams.departure_date}
                      />
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="form-group">
                      <label htmlFor="adults">Adultos</label>
                      <select
                        id="adults"
                        name="adults"
                        value={searchParams.adults}
                        onChange={handleInputChange}
                      >
                        {[1,2,3,4,5,6,7,8,9].map(num => (
                          <option key={num} value={num}>{num}</option>
                        ))}
                      </select>
                    </div>

                    <div className="form-group">
                      <label htmlFor="children">Crianças</label>
                      <select
                        id="children"
                        name="children"
                        value={searchParams.children}
                        onChange={handleInputChange}
                      >
                        {[0,1,2,3,4,5,6,7,8,9].map(num => (
                          <option key={num} value={num}>{num}</option>
                        ))}
                      </select>
                    </div>

                    <div className="form-group">
                      <label htmlFor="travel_class">Classe</label>
                      <select
                        id="travel_class"
                        name="travel_class"
                        value={searchParams.travel_class}
                        onChange={handleInputChange}
                      >
                        <option value="ECONOMY">Econômica</option>
                        <option value="PREMIUM_ECONOMY">Econômica Premium</option>
                        <option value="BUSINESS">Executiva</option>
                        <option value="FIRST">Primeira Classe</option>
                      </select>
                    </div>
                  </div>

                  <button type="submit" className="search-button" disabled={loading}>
                    {loading ? 'Buscando...' : '🔍 Buscar Voos'}
                  </button>
                </form>
              </section>

              {/* Error Message */}
              {error && (
                <div className="error-message">
                  <p>{error}</p>
                </div>
              )}

              {/* Results Section */}
              {flights.length > 0 && (
                <section className="results-section">
                  <div className="results-header">
                    <h3>Voos Encontrados ({flights.length})</h3>
                    <div className="sort-controls">
                      <label htmlFor="sortBy">Ordenar por:</label>
                      <select
                        id="sortBy"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value)}
                      >
                        <option value="price">Preço</option>
                        <option value="duration">Duração</option>
                        <option value="departure">Horário de Partida</option>
                      </select>
                    </div>
                  </div>

                  <div className="flights-grid">
                    {filteredFlights.map((flight) => {
                      const segment = flight.itineraries[0]?.segments[0];
                      const lastSegment = flight.itineraries[0]?.segments[flight.itineraries[0].segments.length - 1];
                      const stops = flight.itineraries[0]?.segments.length - 1;

                      return (
                        <div key={flight.id} className="flight-card">
                          <div className="flight-header">
                            <div className="airline-info">
                              <strong>{segment?.carrierCode || 'N/A'}</strong>
                              <span className="flight-number">{segment?.number || ''}</span>
                            </div>
                            <div className="price-info">
                              <span className="price">{flight.price.currency} {flight.price.grandTotal}</span>
                            </div>
                          </div>

                          <div className="flight-route">
                            <div className="departure">
                              <div className="airport-code">{segment?.departure.iataCode}</div>
                              <div className="time">{formatDateTime(segment?.departure.at)}</div>
                            </div>

                            <div className="flight-info">
                              <div className="duration">{formatDuration(flight.itineraries[0]?.duration)}</div>
                              <div className="stops">
                                {stops === 0 ? 'Direto' : `${stops} parada${stops > 1 ? 's' : ''}`}
                              </div>
                            </div>

                            <div className="arrival">
                              <div className="airport-code">{lastSegment?.arrival.iataCode}</div>
                              <div className="time">{formatDateTime(lastSegment?.arrival.at)}</div>
                            </div>
                          </div>

                          <div className="flight-actions">
                            <button 
                              className="favorite-button"
                              onClick={() => addToFavorites(flight)}
                            >
                              ❤️ Favoritar
                            </button>
                            <button className="select-button">
                              Selecionar Voo
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          ) : (
            /* Favorites Section */
            <section className="favorites-section">
              <h3>Seus Voos Favoritos</h3>
              {favorites.length === 0 ? (
                <div className="empty-favorites">
                  <p>Você ainda não tem voos favoritos.</p>
                  <button 
                    className="search-button"
                    onClick={() => setShowFavorites(false)}
                  >
                    Buscar Voos
                  </button>
                </div>
              ) : (
                <div className="favorites-grid">
                  {favorites.map((favorite) => (
                    <div key={favorite.id} className="favorite-card">
                      <div className="flight-header">
                        <div className="airline-info">
                          <strong>{favorite.airline}</strong>
                        </div>
                        <div className="price-info">
                          <span className="price">{favorite.currency} {favorite.price}</span>
                        </div>
                      </div>

                      <div className="flight-route">
                        <div className="departure">
                          <div className="airport-code">{favorite.origin}</div>
                          <div className="time">{formatDateTime(favorite.departure_time)}</div>
                        </div>

                        <div className="flight-info">
                          <div className="duration">{formatDuration(favorite.duration)}</div>
                        </div>

                        <div className="arrival">
                          <div className="airport-code">{favorite.destination}</div>
                          <div className="time">{formatDateTime(favorite.arrival_time)}</div>
                        </div>
                      </div>

                      <div className="flight-actions">
                        <button 
                          className="remove-favorite-button"
                          onClick={() => removeFromFavorites(favorite.id)}
                        >
                          🗑️ Remover
                        </button>
                        <button className="select-button">
                          Buscar Novamente
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="footer">
        <div className="container">
          <p>&copy; 2024 AeroSearch. Encontre os melhores voos com facilidade.</p>
        </div>
      </footer>
    </div>
  );
}

export default App;