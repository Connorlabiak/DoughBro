using System.Text.Json.Serialization;

namespace DoughBro.src.DTOs
{
    public class CreateUserProfileRequest
    {
        [JsonPropertyName("firstName")]
        public required string FirstName { get; set; }

        [JsonPropertyName("email")]
        public required string Email { get; set; }
    }
}
