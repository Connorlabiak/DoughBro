using Google.Cloud.Firestore;

namespace DoughBro.src.Models
{
	[FirestoreData]
	public class UserModel
	{
		[FirestoreDocumentId]
		public required string Id { get; set; }

		[FirestoreProperty("firstName")]
		public required string FirstName { get; set; }

		[FirestoreProperty("email")]
		public required string Email { get; set; }

		[FirestoreProperty("createdAt")]
		public DateTime CreatedAt { get; set; }
	}
}
